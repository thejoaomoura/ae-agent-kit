/* MY_SCRIPT.jsx — starting template. Run it by hand (File > Scripts > Run Script File) or with ae_run.py. */
var MY_SCRIPT = (function () {
    var api = {};

    // Pure functions go here (testable in Node without AE).
    api.trim = function (s) { return String(s).replace(/^\s+|\s+$/g, ""); };

    api.run = function (args) {
        var result = { ok: false, script: "my_script", made: 0, message: "" };
        var comp = app.project.activeItem;
        if (!comp || !(comp instanceof CompItem)) { throw new Error("Open a composition."); }
        app.beginUndoGroup("My script");
        try {
            // ... changes ...
        } finally {
            app.endUndoGroup();
        }
        result.ok = true;
        result.message = result.made + " items.";
        return result;
    };
    return api;
})();

if (typeof app !== "undefined" && typeof $ !== "undefined") {
    (function () {
        var args = $.global.AE_ARGS ? $.global.AE_ARGS : {};
        try {
            var r = MY_SCRIPT.run(args);
            $.global.AE_RESULT = r;
            if (!$.global.AE_ARGS) { alert(r.message); }
        } catch (err) {
            $.global.AE_RESULT = { ok: false, message: String(err.message || err), line: err.line };
            if (!$.global.AE_ARGS) { alert("Error: " + err.message); }
        }
    })();
}
