/*
 * batch_render.jsx — adds many comps to the Render Queue at once, with templates and consistent names.
 *
 * Which comps are added (args.select):
 *   "selected"  -> comps selected in the Project panel (default)
 *   "prefix"    -> comps whose name starts with args.prefix (e.g. "AL_" for stream alerts)
 *   "folder"    -> comps inside the args.folder folder of the Project panel
 *
 * Options (args): outDir (required outside the UI), omTemplate, rsTemplate,
 *   suffix (e.g. "_v02"), skipQueued (true), render (false = queue only),
 *   writeBat (true = writes render_aerender.bat next to the project, to render without opening AE).
 *
 * How to run: File > Scripts > Run Script File... or
 *   python ae_run.py batch_render.jsx --args "{\"select\":\"prefix\",\"prefix\":\"AL_\",\"outDir\":\"D:/renders\",\"omTemplate\":\"High Quality with Alpha\"}"
 * Target: ExtendScript (ES3).
 */

var BATCHRENDER = (function () {
    var api = {};

    // Windows-safe file name (strips \ / : * ? " < > | and surrounding spaces).
    api.safeName = function (s) {
        return String(s).replace(/[\\\/:\*\?"<>\|]+/g, "_").replace(/^\s+|\s+$/g, "");
    };

    api.contains = function (arr, value) {           // Array.indexOf does not exist in ES3
        for (var i = 0; i < arr.length; i++) { if (arr[i] === value) { return true; } }
        return false;
    };

    // File extension the template picked (".mov", ".mp4", "_[#####].png"...).
    api.extensionOf = function (fileName) {
        var m = String(fileName).match(/(_\[#+\])?\.[A-Za-z0-9]+$/);
        return m ? m[0] : "";
    };

    // Joins folder and file with "/" (ExtendScript accepts "/" on Windows).
    api.joinPath = function (dir, name) {
        dir = String(dir).replace(/\\/g, "/").replace(/\/+$/, "");
        return dir + "/" + name;
    };

    // Builds one aerender line for a comp (used in the .bat).
    api.aerenderLine = function (aerenderExe, projectPath, compName, outPath, omTemplate, rsTemplate) {
        var q = function (s) { return "\"" + String(s).replace(/\//g, "\\") + "\""; };
        var line = q(aerenderExe) + " -project " + q(projectPath) + " -comp \"" + compName + "\"";
        if (rsTemplate) { line += " -RStemplate \"" + rsTemplate + "\""; }
        if (omTemplate) { line += " -OMtemplate \"" + omTemplate + "\""; }
        line += " -output " + q(outPath) + " -mfr ON 90 -v ERRORS_AND_PROGRESS";
        return line;
    };

    api.collectComps = function (args) {
        var proj = app.project;
        var mode = args.select || "selected";
        var comps = [];
        var i;
        if (mode === "selected") {
            var sel = proj.selection;
            for (i = 0; i < sel.length; i++) { if (sel[i] instanceof CompItem) { comps.push(sel[i]); } }
        } else if (mode === "prefix") {
            if (!args.prefix) { throw new Error("Pass args.prefix (e.g. \"AL_\")."); }
            for (i = 1; i <= proj.numItems; i++) {
                var it = proj.item(i);
                if (it instanceof CompItem && it.name.indexOf(args.prefix) === 0) { comps.push(it); }
            }
        } else if (mode === "folder") {
            var folder = null;
            for (i = 1; i <= proj.numItems; i++) {
                if (proj.item(i) instanceof FolderItem && proj.item(i).name === args.folder) { folder = proj.item(i); break; }
            }
            if (!folder) { throw new Error("Folder not found in the Project panel: " + args.folder); }
            for (i = 1; i <= folder.numItems; i++) { if (folder.item(i) instanceof CompItem) { comps.push(folder.item(i)); } }
        } else {
            throw new Error("Unknown select: " + mode + " (use selected, prefix or folder).");
        }
        return comps;
    };

    // Comps already in the queue as QUEUED (to avoid duplicates).
    api.queuedComps = function () {
        var rq = app.project.renderQueue;
        var names = [];
        for (var i = 1; i <= rq.numItems; i++) {
            if (rq.item(i).status === RQItemStatus.QUEUED) { names.push(rq.item(i).comp.name); }
        }
        return names;
    };

    api.run = function (args) {
        var result = { ok: false, script: "batch_render", made: 0, skipped: [], outputs: [], message: "" };
        if (!app.project) { throw new Error("No project is open."); }
        var outDir = args.outDir;
        if (!outDir) {
            var picked = Folder.selectDialog("Output folder for the renders");
            if (!picked) { result.message = "Cancelado."; return result; }
            outDir = picked.fsName;
        }
        var outFolder = new Folder(outDir);
        if (!outFolder.exists && !outFolder.create()) { throw new Error("Could not create the folder: " + outDir); }

        var comps = api.collectComps(args);
        if (!comps.length) { throw new Error("No comp matches that criterion."); }
        var skipQueued = (args.skipQueued !== false);
        var already = skipQueued ? api.queuedComps() : [];
        var suffix = args.suffix || "";
        var bat = [];
        var aerenderExe = Folder.appPackage.fsName + "\\aerender.exe";   // ...\Support Files\aerender.exe

        app.beginUndoGroup("Batch render: queue");
        try {
            for (var i = 0; i < comps.length; i++) {
                var comp = comps[i];
                if (api.contains(already, comp.name)) { result.skipped.push(comp.name); continue; }
                var rqItem = app.project.renderQueue.items.add(comp);
                if (args.rsTemplate) {
                    if (!api.contains(rqItem.templates, args.rsTemplate)) {
                        throw new Error("Render Settings template not found: \"" + args.rsTemplate + "\". Available: " + rqItem.templates.join(", "));
                    }
                    rqItem.applyTemplate(args.rsTemplate);
                }
                var om = rqItem.outputModule(1);
                if (args.omTemplate) {
                    if (!api.contains(om.templates, args.omTemplate)) {
                        throw new Error("Output Module template not found: \"" + args.omTemplate + "\". Available: " + om.templates.join(", "));
                    }
                    om.applyTemplate(args.omTemplate);
                }
                var ext = api.extensionOf(om.file ? om.file.name : "") || ".mov";
                var outPath = api.joinPath(outFolder.fsName, api.safeName(comp.name) + suffix + ext);
                om.file = new File(outPath);
                result.outputs.push(outPath);
                bat.push(api.aerenderLine(aerenderExe, app.project.file ? app.project.file.fsName : "PROJETO.aep",
                                          comp.name, outPath, args.omTemplate, args.rsTemplate));
                result.made++;
            }
        } finally {
            app.endUndoGroup();
        }

        if (args.writeBat !== false && app.project.file && bat.length) {
            var batFile = new File(app.project.file.parent.fsName + "/render_aerender.bat");
            batFile.encoding = "UTF-8";
            if (batFile.open("w")) {
                batFile.lineFeed = "Windows";
                batFile.writeln("@echo off");
                batFile.writeln("chcp 65001 > nul");
                batFile.writeln("rem Save the project first: aerender reads the .aep from disk.");
                for (var b = 0; b < bat.length; b++) { batFile.writeln(bat[b]); }
                batFile.writeln("pause");
                batFile.close();
                result.bat = batFile.fsName;
            }
        }

        if (args.render === true) {
            app.project.renderQueue.render();             // blocks AE until it finishes
        }
        result.ok = true;
        result.message = result.made + " comps queued" + (result.skipped.length ? (", " + result.skipped.length + " were already queued") : "") +
            (args.render === true ? ", render finished." : ". Click Render or run the .bat.");
        return result;
    };

    return api;
})();

if (typeof app !== "undefined" && typeof $ !== "undefined") {
    (function () {
        var args = ($.global.AE_ARGS) ? $.global.AE_ARGS : {};
        try {
            var r = BATCHRENDER.run(args);
            $.global.AE_RESULT = r;
            if (!$.global.AE_ARGS) { alert(r.message); }
        } catch (err) {
            $.global.AE_RESULT = { ok: false, script: "batch_render", message: String(err.message || err), line: err.line };
            if (!$.global.AE_ARGS) { alert("Batch render: " + err.message); }
        }
    })();
}
