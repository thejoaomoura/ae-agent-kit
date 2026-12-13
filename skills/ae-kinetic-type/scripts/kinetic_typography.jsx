/*
 * kinetic_typography.jsx — creates one animated text layer per lyric line.
 *
 * Input (UTF-8), one of these formats:
 *   LRC  ->  [00:12.40]First lyric line
 *   TSV  ->  12.40<TAB>14.10<TAB>First lyric line               (start, end, text)
 *            12.40|14.10|First lyric line                        ("|" also works)
 *            00:12.40<TAB>First lyric line                       (no end: ends where the next starts)
 * Times in seconds (12.4) or mm:ss.xx (00:12.40).
 *
 * Intro styles (args.style):
 *   "pop"        -> scale 60% -> 108% -> 100% with overshoot, fast opacity ramp.
 *   "typewriter" -> letters appear left to right (Text Animator + Range Selector).
 *   "slide"      -> letters rise 60 px and appear in a cascade.
 * All of them fade out over 0.15 s at the end of the line.
 *
 * Options (args): lyrics, style, font, fontSize, color [r,g,b] 0..1, maxChars,
 *                newComp {width,height,fps,name}, beatsCsv, snapTolerance.
 *
 * How to run: File > Scripts > Run Script File... or
 *   python ae_run.py kinetic_typography.jsx --args "{\"lyrics\":\"C:/x/lyrics.lrc\",\"style\":\"pop\"}"
 * Target: ExtendScript (ES3).
 */

var KINETIC = (function () {
    var api = {};

    api.trim = function (s) { return String(s).replace(/^\s+|\s+$/g, ""); };

    // "12.4" -> 12.4 ; "00:12.40" -> 12.4 ; "1:02:03.5" -> 3723.5 ; invalid -> NaN
    api.parseTime = function (s) {
        s = api.trim(s);
        if (!/^\d+(:\d+){0,2}(\.\d+)?$/.test(s)) { return NaN; }
        var parts = s.split(":");
        var total = 0;
        for (var i = 0; i < parts.length; i++) { total = total * 60 + parseFloat(parts[i]); }
        return total;
    };

    // Turns the lyrics text into a sorted [{start, end, text}]. end = NaN when not given.
    api.parseLyrics = function (text) {
        var lines = String(text).split(/\r\n|\r|\n/);
        var items = [];
        var lrc = /^\[(\d+:\d+(?:\.\d+)?)\](.*)$/;
        for (var i = 0; i < lines.length; i++) {
            var line = api.trim(lines[i]);
            if (line === "" || line.charAt(0) === "#") { continue; }
            var m = line.match(lrc);
            if (m) {
                var txt = api.trim(m[2]);
                if (txt !== "") { items.push({ start: api.parseTime(m[1]), end: NaN, text: txt }); }
                continue;
            }
            if (line.charAt(0) === "[") { continue; }               // LRC tags such as [ar:Artist]
            var f = line.split(/\t|\|/);
            if (f.length >= 3 && !isNaN(api.parseTime(f[0])) && !isNaN(api.parseTime(f[1]))) {
                items.push({ start: api.parseTime(f[0]), end: api.parseTime(f[1]), text: api.trim(f.slice(2).join(" ")) });
            } else if (f.length === 2 && !isNaN(api.parseTime(f[0]))) {
                items.push({ start: api.parseTime(f[0]), end: NaN, text: api.trim(f[1]) });
            }
        }
        items.sort(function (a, b) { return a.start - b.start; });
        for (var j = 0; j < items.length; j++) {
            if (isNaN(items[j].end)) {
                items[j].end = (j + 1 < items.length) ? items[j + 1].start : items[j].start + 2.5;
            }
            if (items[j].end <= items[j].start) { items[j].end = items[j].start + 0.5; }
        }
        return items;
    };

    // Wraps into lines of up to maxChars, only at spaces. "\r" is AE's line break.
    api.wrap = function (text, maxChars) {
        if (!maxChars || text.length <= maxChars) { return text; }
        var words = text.split(" ");
        var rows = [];
        var cur = "";
        for (var i = 0; i < words.length; i++) {
            var cand = cur === "" ? words[i] : cur + " " + words[i];
            if (cand.length > maxChars && cur !== "") { rows.push(cur); cur = words[i]; } else { cur = cand; }
        }
        if (cur !== "") { rows.push(cur); }
        return rows.join("\r");
    };

    // Snaps the start to the nearest beat when it is within the tolerance.
    api.snapToBeats = function (t, beats, tol) {
        var best = t;
        var bestD = tol;
        for (var i = 0; i < beats.length; i++) {
            var d = Math.abs(beats[i] - t);
            if (d <= bestD) { best = beats[i]; bestD = d; }
        }
        return best;
    };

    // Reads only the 1st numeric column of a beats CSV (same format as beatcut).
    api.parseBeatsCsv = function (text) {
        var lines = String(text).split(/\r\n|\r|\n/);
        var out = [];
        for (var i = 0; i < lines.length; i++) {
            var t = parseFloat(api.trim(String(lines[i]).split(/[,;\t]/)[0]));
            if (!isNaN(t)) { out.push(t); }
        }
        return out;
    };

    // How many KeyframeEase objects the property needs (non-spatial 2D/3D = one per dimension).
    api.easeDims = function (prop) {
        if (prop.propertyValueType === PropertyValueType.TwoD) { return 2; }
        if (prop.propertyValueType === PropertyValueType.ThreeD) { return 3; }
        return 1;
    };

    // Eases one keyframe: high influence = smooth slow-down (no "linear" look).
    api.ease = function (prop, keyIndex, inInfl, outInfl) {
        var n = api.easeDims(prop);
        var ins = [];
        var outs = [];
        for (var i = 0; i < n; i++) {
            ins.push(new KeyframeEase(0, inInfl));
            outs.push(new KeyframeEase(0, outInfl));
        }
        prop.setTemporalEaseAtKey(keyIndex, ins, outs);
    };

    // Sets keyframes [[time, value, inInfl, outInfl], ...] and eases each one.
    api.keys = function (prop, list) {
        for (var i = 0; i < list.length; i++) {
            var idx = prop.addKey(list[i][0]);
            prop.setValueAtKey(idx, list[i][1]);
        }
        for (var j = 0; j < list.length; j++) {
            api.ease(prop, prop.nearestKeyIndex(list[j][0]), list[j][2], list[j][3]);
        }
    };

    api.readTextFile = function (path) {
        var f = new File(path);
        if (!f.exists) { throw new Error("File not found: " + path); }
        f.encoding = "UTF-8";
        if (!f.open("r")) { throw new Error("Could not open: " + path); }
        var t = f.read();
        f.close();
        return t;
    };

    // Text Animator with a Range Selector whose Start goes 0 to 100%: reveals letters in sequence.
    api.addReveal = function (layer, t0, dur, withRise) {
        var animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
        var anim = animators.addProperty("ADBE Text Animator");
        var aIdx = anim.propertyIndex;                        // keep the index: addProperty invalidates references
        anim.name = "Revelar";
        animators.property(aIdx).property("ADBE Text Animator Properties").addProperty("ADBE Text Opacity");
        if (withRise) {
            animators.property(aIdx).property("ADBE Text Animator Properties").addProperty("ADBE Text Position 3D");
        }
        animators.property(aIdx).property("ADBE Text Selectors").addProperty("ADBE Text Selector");

        var props = animators.property(aIdx).property("ADBE Text Animator Properties");
        props.property("ADBE Text Opacity").setValue(0);
        if (withRise) {
            var p = props.property("ADBE Text Position 3D");
            try { p.setValue([0, 60, 0]); } catch (e) { p.setValue([0, 60]); }
        }
        var start = animators.property(aIdx).property("ADBE Text Selectors").property(1).property("ADBE Text Percent Start");
        api.keys(start, [[t0, 0, 33, 80], [t0 + dur, 100, 85, 33]]);
    };

    api.styleLayer = function (layer, opts) {
        var srcText = layer.property("Source Text");
        var doc = srcText.value;
        doc.resetCharStyle();
        doc.fontSize = opts.fontSize;
        doc.font = opts.font;
        doc.applyFill = true;
        doc.fillColor = opts.color;
        doc.applyStroke = false;
        doc.justification = ParagraphJustification.CENTER_JUSTIFY;
        doc.tracking = 10;
        srcText.setValue(doc);
    };

    // Centers the anchor on the text and the layer in the comp.
    api.center = function (layer, comp, t) {
        var r = layer.sourceRectAtTime(t, false);
        layer.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([r.left + r.width / 2, r.top + r.height / 2]);
        layer.property("ADBE Transform Group").property("ADBE Position").setValue([comp.width / 2, comp.height / 2]);
    };

    api.animateLine = function (layer, item, style) {
        var tr = layer.property("ADBE Transform Group");
        var lineDur = item.end - item.start;
        var t0 = item.start;
        var reveal = Math.min(lineDur * 0.6, Math.max(0.2, item.text.length * 0.03));
        var opacity = tr.property("ADBE Opacity");
        var outFade = Math.min(0.15, lineDur / 4);

        if (style === "pop") {
            var inDur = Math.min(0.35, lineDur / 2);
            api.keys(tr.property("ADBE Scale"), [
                [t0, [60, 60, 100], 33, 90],
                [t0 + inDur * 0.6, [108, 108, 100], 60, 60],
                [t0 + inDur, [100, 100, 100], 85, 33]
            ]);
            api.keys(opacity, [[t0, 0, 33, 70], [t0 + Math.min(0.12, inDur), 100, 70, 33],
                               [item.end - outFade, 100, 33, 70], [item.end, 0, 70, 33]]);
        } else {
            api.addReveal(layer, t0, reveal, style === "slide");
            api.keys(opacity, [[item.end - outFade, 100, 33, 70], [item.end, 0, 70, 33]]);
        }
    };

    api.run = function (args) {
        var result = { ok: false, script: "kinetic_typography", made: 0, message: "" };
        var path = args.lyrics;
        if (!path) {
            var picked = File.openDialog("Choose the lyrics (.lrc, .tsv or .txt)", "*.lrc;*.tsv;*.txt");
            if (!picked) { result.message = "Cancelado."; return result; }
            path = picked.fsName;
        }
        var items = api.parseLyrics(api.readTextFile(path));
        if (!items.length) { throw new Error("No timed line found in the lyrics."); }

        var beats = args.beatsCsv ? api.parseBeatsCsv(api.readTextFile(args.beatsCsv)) : [];
        var tol = (args.snapTolerance !== undefined) ? args.snapTolerance : 0.12;
        var style = args.style || "pop";
        if (style !== "pop" && style !== "typewriter" && style !== "slide") {
            throw new Error("Unknown style: " + style + " (use pop, typewriter or slide).");
        }
        var opts = {
            font: args.font || "Arial-BoldMT",
            fontSize: args.fontSize || 110,
            color: args.color || [1, 1, 1],
            maxChars: (args.maxChars !== undefined) ? args.maxChars : 22
        };

        app.beginUndoGroup("Kinetic typography");
        try {
            var comp;
            if (args.newComp) {
                var nc = args.newComp;
                var last = items[items.length - 1].end + 1;
                comp = app.project.items.addComp(nc.name || "KINETIC_LETRA", nc.width || 1920, nc.height || 1080,
                                                 1, last, nc.fps || 30);
                comp.openInViewer();
            } else {
                comp = app.project.activeItem;
                if (!comp || !(comp instanceof CompItem)) {
                    throw new Error("Open a composition or pass newComp in the arguments.");
                }
            }
            for (var i = 0; i < items.length; i++) {
                var it = items[i];
                if (beats.length) {
                    var snapped = api.snapToBeats(it.start, beats, tol);
                    if (snapped < it.end - 0.1) { it.start = snapped; }
                }
                if (it.start >= comp.duration) { continue; }
                var layer = comp.layers.addText(api.wrap(it.text, opts.maxChars));
                layer.name = (i + 1) + " " + it.text.substr(0, 24);
                api.styleLayer(layer, opts);
                layer.inPoint = it.start;
                layer.outPoint = Math.min(it.end, comp.duration);
                api.center(layer, comp, it.start);
                api.animateLine(layer, it, style);
                result.made++;
            }
        } finally {
            app.endUndoGroup();
        }
        result.ok = true;
        result.message = result.made + " lines animated (" + style + ").";
        return result;
    };

    return api;
})();

if (typeof app !== "undefined" && typeof $ !== "undefined") {
    (function () {
        var args = ($.global.AE_ARGS) ? $.global.AE_ARGS : {};
        try {
            var r = KINETIC.run(args);
            $.global.AE_RESULT = r;
            if (!$.global.AE_ARGS) { alert(r.message); }
        } catch (err) {
            $.global.AE_RESULT = { ok: false, script: "kinetic_typography", message: String(err.message || err), line: err.line };
            if (!$.global.AE_ARGS) { alert("Kinetic: " + err.message); }
        }
    })();
}
