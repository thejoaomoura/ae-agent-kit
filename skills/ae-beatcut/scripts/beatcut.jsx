/*
 * beatcut.jsx — marks and cuts layers on the beats of the music.
 *
 * Input: a beats CSV (made by beats_from_audio.py), one line per beat:
 *     time,strength,kind
 *     0.512,0.83,beat
 *     1.024,1.00,downbeat
 * Only the 1st column (time in seconds) is required; the header is optional.
 *
 * Modes:
 *   "markers" -> puts a marker on the comp (or on the selected layer) at every beat.
 *   "cut"     -> takes the selected layers and builds a cut: each interval between
 *                two beats gets the next layer in the list (round robin).
 *
 * How to run:
 *   - From the UI: File > Scripts > Run Script File... (opens a dialog for the CSV).
 *   - From an agent (Claude Code, Codex): python ae_run.py beatcut.jsx --args "{\"csv\":\"C:/x/beats.csv\",\"mode\":\"cut\"}"
 *
 * Target: ExtendScript (ES3). No native JSON, no Array.indexOf/forEach/map, no String.trim.
 */

var BEATCUT = (function () {
    var api = {};

    // Trims whitespace at both ends (String.prototype.trim does not exist in ES3).
    api.trim = function (s) {
        return String(s).replace(/^\s+|\s+$/g, "");
    };

    // Reads the text of a beats CSV and returns a sorted array of unique times (seconds).
    api.parseBeatsCsv = function (text) {
        var lines = String(text).split(/\r\n|\r|\n/);
        var out = [];
        for (var i = 0; i < lines.length; i++) {
            var line = api.trim(lines[i]);
            if (line === "" || line.charAt(0) === "#") { continue; }
            var first = api.trim(line.split(/[,;\t]/)[0]);
            var t = parseFloat(first);
            if (isNaN(t)) { continue; }          // header ("time") or junk: skip
            if (t < 0) { continue; }
            out.push(t);
        }
        out.sort(function (a, b) { return a - b; });
        var dedup = [];
        for (var j = 0; j < out.length; j++) {
            if (j === 0 || out[j] - out[j - 1] > 0.0005) { dedup.push(out[j]); }
        }
        return dedup;
    };

    // Rounds a time to the nearest comp frame (avoids cuts "between frames").
    api.snapToFrame = function (t, frameDuration) {
        return Math.round(t / frameDuration) * frameDuration;
    };

    // Applies the offset (in frames), skips beats (every N) and trims the list to the comp duration.
    api.prepareTimes = function (beats, opts) {
        var fd = opts.frameDuration;
        var every = Math.max(1, opts.every || 1);
        var offset = (opts.offsetFrames || 0) * fd;
        var res = [];
        for (var i = 0; i < beats.length; i += every) {
            var t = api.snapToFrame(beats[i] + offset, fd);
            if (t < 0 || t > opts.compDuration) { continue; }
            if (res.length && Math.abs(t - res[res.length - 1]) < fd / 2) { continue; }
            res.push(t);
        }
        return res;
    };

    // Reads a text file (UTF-8). Throws a clear error if it cannot be opened.
    api.readTextFile = function (path) {
        var f = new File(path);
        if (!f.exists) { throw new Error("File not found: " + path); }
        f.encoding = "UTF-8";
        if (!f.open("r")) { throw new Error("Could not open: " + path); }
        var txt = f.read();
        f.close();
        return txt;
    };

    // Sets a layer's in/out without breaking the "in < out" rule halfway.
    api.setInOut = function (layer, inT, outT) {
        if (inT >= layer.outPoint) {
            layer.outPoint = outT;
            layer.inPoint = inT;
        } else {
            layer.inPoint = inT;
            layer.outPoint = outT;
        }
    };

    // "markers" mode: one marker per beat, on the comp or on the layer.
    api.addMarkers = function (target, times, label) {
        for (var i = 0; i < times.length; i++) {
            var mv = new MarkerValue(label + " " + (i + 1));
            target.setValueAtTime(times[i], mv);
        }
        return times.length;
    };

    // "cut" mode: spreads the selected layers over the intervals between beats.
    api.buildCut = function (comp, sourceLayers, times) {
        var cursors = [];                      // where each clip resumes (seconds into the media)
        for (var c = 0; c < sourceLayers.length; c++) { cursors.push(0); }
        var made = 0;
        for (var i = 0; i < times.length - 1; i++) {
            var k = i % sourceLayers.length;
            var src = sourceLayers[k];
            var segIn = times[i];
            var segOut = times[i + 1];
            var segLen = segOut - segIn;
            var dup = src.duplicate();
            dup.enabled = true;
            dup.name = src.name + " #" + (i + 1);

            var isStill = false;
            try { isStill = dup.source && dup.source.mainSource && dup.source.mainSource.isStill; } catch (e1) { isStill = false; }

            if (isStill) {
                dup.startTime = segIn;
            } else {
                var srcDur = dup.source ? dup.source.duration : comp.duration;
                if (cursors[k] + segLen > srcDur) { cursors[k] = 0; }   // media ran out: loop back to the start
                dup.startTime = segIn - cursors[k];
                cursors[k] += segLen;
            }
            api.setInOut(dup, segIn, segOut);
            dup.moveToBeginning();
            made++;
        }
        for (var s = 0; s < sourceLayers.length; s++) { sourceLayers[s].enabled = false; }  // hide the originals
        return made;
    };

    api.run = function (args) {
        var result = { ok: false, script: "beatcut", made: 0, message: "" };
        var comp = app.project.activeItem;
        if (!comp || !(comp instanceof CompItem)) {
            throw new Error("Open a composition and click its timeline before running.");
        }
        var csvPath = args.csv;
        if (!csvPath) {
            var picked = File.openDialog("Choose the beats CSV", "*.csv;*.txt");
            if (!picked) { result.message = "Cancelado."; return result; }
            csvPath = picked.fsName;
        }
        var mode = args.mode || "markers";
        var beats = api.parseBeatsCsv(api.readTextFile(csvPath));
        if (beats.length < 2) { throw new Error("The CSV has fewer than 2 valid beats."); }

        var times = api.prepareTimes(beats, {
            frameDuration: comp.frameDuration,
            compDuration: comp.duration,
            every: args.every,
            offsetFrames: args.offsetFrames
        });

        app.beginUndoGroup("Beatcut (" + mode + ")");
        try {
            if (mode === "markers") {
                var target = comp.markerProperty;
                if (args.onSelectedLayer && comp.selectedLayers.length) { target = comp.selectedLayers[0].marker; }
                result.made = api.addMarkers(target, times, args.label || "beat");
            } else if (mode === "cut") {
                var sel = comp.selectedLayers;
                if (!sel.length) { throw new Error("Select the layers (clips or comic panels) that go into the cut."); }
                var layers = [];
                for (var i = 0; i < sel.length; i++) { layers.push(sel[i]); }
                result.made = api.buildCut(comp, layers, times);
            } else {
                throw new Error("Unknown mode: " + mode + " (use markers or cut).");
            }
        } finally {
            app.endUndoGroup();
        }
        result.ok = true;
        result.message = result.made + " items created in \"" + comp.name + "\" from " + beats.length + " beats.";
        return result;
    };

    return api;
})();

// Runs only inside After Effects (in tests "app" does not exist and only the functions load).
if (typeof app !== "undefined" && typeof $ !== "undefined") {
    (function () {
        var args = ($.global.AE_ARGS) ? $.global.AE_ARGS : {};
        try {
            var r = BEATCUT.run(args);
            $.global.AE_RESULT = r;
            if (!$.global.AE_ARGS) { alert(r.message); }
        } catch (err) {
            $.global.AE_RESULT = { ok: false, script: "beatcut", message: String(err.message || err), line: err.line };
            if (!$.global.AE_ARGS) { alert("Beatcut: " + err.message); }
        }
    })();
}
