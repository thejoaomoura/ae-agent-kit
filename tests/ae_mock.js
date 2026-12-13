/*
 * ae_mock.js — a minimal imitation of the After Effects object model, for testing in Node only.
 * Runs INSIDE the vm context (so "instanceof CompItem" works). Gets __fs and __path from outside.
 * Imitates the rules that break real scripts most often:
 *   - setTemporalEaseAtKey needs 1, 2 or 3 KeyframeEase objects depending on the value type;
 *   - an ease influence outside [0.1, 100] throws;
 *   - inPoint >= outPoint throws;
 *   - addProperty on a group invalidates old references to that group's children.
 */
var PropertyValueType = { NO_VALUE: 0, ThreeD_SPATIAL: 1, ThreeD: 2, TwoD_SPATIAL: 3, TwoD: 4, OneD: 5,
    COLOR: 6, CUSTOM_VALUE: 7, MARKER: 8, LAYER_INDEX: 9, MASK_INDEX: 10, SHAPE: 11, TEXT_DOCUMENT: 12 };
var ParagraphJustification = { LEFT_JUSTIFY: 1, CENTER_JUSTIFY: 2, RIGHT_JUSTIFY: 3 };
var RQItemStatus = { QUEUED: 1, DONE: 2, UNQUEUED: 3, NEEDS_OUTPUT: 4 };
var __log = { undoOpen: 0, undoGroups: [], alerts: [], rendered: 0 };
function alert(m) { __log.alerts.push(String(m)); }

function MarkerValue(comment) { this.comment = comment; this.duration = 0; }
function KeyframeEase(speed, influence) {
    if (influence < 0.1 || influence > 100) { throw new Error("KeyframeEase influence outside [0.1,100]: " + influence); }
    this.speed = speed; this.influence = influence;
}

var TYPES = {
    "ADBE Scale": PropertyValueType.ThreeD, "ADBE Opacity": PropertyValueType.OneD,
    "ADBE Position": PropertyValueType.TwoD_SPATIAL, "ADBE Anchor Point": PropertyValueType.TwoD_SPATIAL,
    "ADBE Text Opacity": PropertyValueType.OneD, "ADBE Text Position 3D": PropertyValueType.ThreeD_SPATIAL,
    "ADBE Text Percent Start": PropertyValueType.OneD, "Marker": PropertyValueType.MARKER
};
var GROUPS = { "ADBE Transform Group": 0, "ADBE Text Properties": 0, "ADBE Text Animators": 1, "ADBE Text Animator": 0,
    "ADBE Text Animator Properties": 1, "ADBE Text Selectors": 1, "ADBE Text Selector": 0 };

function dimsFor(t) {
    if (t === PropertyValueType.TwoD) { return 2; }
    if (t === PropertyValueType.ThreeD) { return 3; }
    return 1;
}

function MockProp(name, parent) {
    this.matchName = name; this.name = name; this.parentProperty = parent; this._valid = true;
    this.propertyValueType = TYPES[name] !== undefined ? TYPES[name] : PropertyValueType.OneD;
    this.value = null; this.keys = [];
}
MockProp.prototype.check = function () { if (!this._valid) { throw new Error("Object is invalid (" + this.matchName + "): reference stored before addProperty"); } };
MockProp.prototype.setValue = function (v) { this.check(); if (this.keys.length) { throw new Error("setValue with keyframes on " + this.matchName); } this.value = v; };
MockProp.prototype.addKey = function (t) {
    this.check();
    for (var i = 0; i < this.keys.length; i++) { if (Math.abs(this.keys[i].t - t) < 1e-9) { return i + 1; } }
    this.keys.push({ t: t, v: null, easeIn: null, easeOut: null });
    this.keys.sort(function (a, b) { return a.t - b.t; });
    for (var j = 0; j < this.keys.length; j++) { if (this.keys[j].t === t) { return j + 1; } }
};
MockProp.prototype.setValueAtKey = function (i, v) { this.check(); this.keys[i - 1].v = v; };
MockProp.prototype.setValueAtTime = function (t, v) { this.setValueAtKey(this.addKey(t), v); };
MockProp.prototype.keyTime = function (i) { return this.keys[i - 1].t; };
MockProp.prototype.keyValue = function (i) { return this.keys[i - 1].v; };
MockProp.prototype.nearestKeyIndex = function (t) {
    this.check();
    var best = 1, d = Infinity;
    for (var i = 0; i < this.keys.length; i++) { var dd = Math.abs(this.keys[i].t - t); if (dd < d) { d = dd; best = i + 1; } }
    return best;
};
MockProp.prototype.setTemporalEaseAtKey = function (i, inE, outE) {
    this.check();
    var need = dimsFor(this.propertyValueType);
    if (inE.length !== need || (outE && outE.length !== need)) {
        throw new Error("setTemporalEaseAtKey em " + this.matchName + ": expected " + need + " eases, got " + inE.length);
    }
    if (i < 1 || i > this.keys.length) { throw new Error("keyIndex out of range"); }
    this.keys[i - 1].easeIn = inE; this.keys[i - 1].easeOut = outE || inE;
};
Object.defineProperty(MockProp.prototype, "numKeys", { get: function () { return this.keys.length; } });

function MockGroup(name, parent) { MockProp.call(this, name, parent); this.children = {}; this.list = []; }
MockGroup.prototype = Object.create(MockProp.prototype);
function makeChild(name, parent) { return (GROUPS[name] !== undefined) ? new MockGroup(name, parent) : new MockProp(name, parent); }
function cloneTree(node, parent) {
    var c = Object.create(Object.getPrototypeOf(node));
    for (var p in node) { if (Object.prototype.hasOwnProperty.call(node, p)) { c[p] = node[p]; } }
    c._valid = true; c.parentProperty = parent;
    if (node instanceof MockGroup) {
        c.children = {}; c.list = [];
        for (var i = 0; i < node.list.length; i++) { var ch = cloneTree(node.list[i], c); c.list.push(ch); c.children[ch.matchName] = ch; }
        for (var k in node.children) { if (!c.children[k]) { c.children[k] = cloneTree(node.children[k], c); } }
    }
    return c;
}
function invalidate(node) { node._valid = false; if (node instanceof MockGroup) { for (var k in node.children) { invalidate(node.children[k]); } } }
MockGroup.prototype.property = function (key) {
    this.check();
    if (typeof key === "number") {
        if (!this.list[key - 1]) { throw new Error("No child " + key + " in " + this.matchName); }
        return this.list[key - 1];
    }
    if (!this.children[key]) { this.children[key] = makeChild(key, this); }
    return this.children[key];
};
// In AE, addProperty invalidates stored references to the group's children. Here the old children
// become invalid objects and the group holds fresh clones, so code that looks them up again by index works.
MockGroup.prototype.addProperty = function (name) {
    this.check();
    var oldList = this.list, oldMap = this.children;
    this.list = []; this.children = {};
    for (var i = 0; i < oldList.length; i++) { var c = cloneTree(oldList[i], this); this.list.push(c); this.children[c.matchName] = c; }
    for (var k in oldMap) { if (!this.children[k]) { this.children[k] = cloneTree(oldMap[k], this); } invalidate(oldMap[k]); }
    var child = makeChild(name, this);
    this.list.push(child); this.children[name] = child; child.propertyIndex = this.list.length;
    for (var j = 0; j < this.list.length; j++) { this.list[j].propertyIndex = j + 1; }
    return child;
};

function TextDocument(text) { this.text = text; }
TextDocument.prototype.resetCharStyle = function () { this.fontSize = 36; };

function Layer(comp, name, kind, opts) {
    opts = opts || {};
    this.containingComp = comp; this.name = name; this.kind = kind; this.enabled = true;
    this._start = 0; this._in = 0; this._out = comp.duration;
    this.source = opts.source || null;
    this.marker = new MockProp("Marker", null);
    this.root = new MockGroup("root", null);
    if (kind === "text") {
        var st = new MockProp("Source Text", null);
        st.propertyValueType = PropertyValueType.TEXT_DOCUMENT; st.value = new TextDocument(name);
        this.root.children["Source Text"] = st;
    }
}
Layer.prototype.property = function (k) { return this.root.property(k); };
Object.defineProperty(Layer.prototype, "startTime", { get: function () { return this._start; },
    set: function (v) { var d = v - this._start; this._start = v; this._in += d; this._out += d; } });
Object.defineProperty(Layer.prototype, "inPoint", { get: function () { return this._in; },
    set: function (v) { if (v >= this._out) { throw new Error("inPoint >= outPoint (" + v + " >= " + this._out + ")"); } this._in = v; } });
Object.defineProperty(Layer.prototype, "outPoint", { get: function () { return this._out; },
    set: function (v) { if (v <= this._in) { throw new Error("outPoint <= inPoint (" + v + " <= " + this._in + ")"); } this._out = v; } });
Layer.prototype.duplicate = function () {
    var d = new Layer(this.containingComp, this.name, this.kind, { source: this.source });
    d._start = this._start; d._in = this._in; d._out = this._out;
    this.containingComp.layers._list.push(d); return d;
};
Layer.prototype.moveToBeginning = function () {};
Layer.prototype.sourceRectAtTime = function () { return { left: -200, top: -80, width: 400, height: 100 }; };

function CompItem(name, w, h, par, dur, fps) {
    this.name = name; this.width = w; this.height = h; this.pixelAspect = par; this.duration = dur;
    this.frameRate = fps; this.frameDuration = 1 / fps; this.markerProperty = new MockProp("Marker", null);
    var self = this;
    this.layers = { _list: [], addText: function (t) { var l = new Layer(self, t, "text"); this._list.push(l); return l; } };
    Object.defineProperty(this.layers, "length", { get: function () { return this._list.length; } });
    this.selectedLayers = [];
}
CompItem.prototype.openInViewer = function () {};
function FolderItem(name, items) { this.name = name; this._items = items || []; }
Object.defineProperty(FolderItem.prototype, "numItems", { get: function () { return this._items.length; } });
FolderItem.prototype.item = function (i) { return this._items[i - 1]; };

function File(p) { this.fsName = String(p).replace(/\//g, __path.sep); this.encoding = "BINARY"; this._buf = null; this._mode = null; this.lineFeed = "Unix"; }
Object.defineProperty(File.prototype, "exists", { get: function () { return __fs.existsSync(this.fsName); } });
Object.defineProperty(File.prototype, "name", { get: function () { return __path.basename(this.fsName); } });
Object.defineProperty(File.prototype, "parent", { get: function () { return new Folder(__path.dirname(this.fsName)); } });
File.prototype.open = function (m) { this._mode = m; if (m === "r") { if (!this.exists) { return false; } this._buf = __fs.readFileSync(this.fsName, "utf8"); } else { this._buf = ""; } return true; };
File.prototype.read = function () { return this._buf; };
File.prototype.write = function (s) { this._buf += s; };
File.prototype.writeln = function (s) { this._buf += s + (this.lineFeed === "Windows" ? "\r\n" : "\n"); };
File.prototype.close = function () { if (this._mode === "w") { __fs.writeFileSync(this.fsName, this._buf, "utf8"); } this._mode = null; };
File.openDialog = function () { throw new Error("dialog opened in automatic mode"); };
function Folder(p) { this.fsName = String(p).replace(/\//g, __path.sep); }
Object.defineProperty(Folder.prototype, "exists", { get: function () { return __fs.existsSync(this.fsName); } });
Folder.prototype.create = function () { __fs.mkdirSync(this.fsName, { recursive: true }); return true; };
Folder.selectDialog = function () { throw new Error("dialog opened in automatic mode"); };
Folder.appPackage = new Folder("C:/Program Files/Adobe/Adobe After Effects 2026/Support Files");

var OM_EXT = { "Lossless": ".avi", "High Quality with Alpha": ".mov", "H.264 - Match Render Settings - 15 Mbps": ".mp4", "PNG Sequence": "_[#####].png" };
function OutputModule(comp) { this.templates = []; for (var k in OM_EXT) { this.templates.push(k); } this.file = new File("C:/tmp/" + comp.name + ".avi"); this.applied = null; }
OutputModule.prototype.applyTemplate = function (n) { if (!OM_EXT[n]) { throw new Error("template inexistente"); } this.applied = n; this.file = new File("C:/tmp/" + "Comp 1" + OM_EXT[n]); };
function RQItem(comp) { this.comp = comp; this.status = RQItemStatus.QUEUED; this.templates = ["Best Settings", "Draft Settings"]; this._om = new OutputModule(comp); this.rs = null; }
RQItem.prototype.outputModule = function () { return this._om; };
RQItem.prototype.applyTemplate = function (n) { this.rs = n; };

var app = {
    beginUndoGroup: function (n) { if (__log.undoOpen) { throw new Error("undo group aninhado"); } __log.undoOpen++; __log.undoGroups.push(n); },
    endUndoGroup: function () { __log.undoOpen--; },
    project: {
        activeItem: null, _items: [], selection: [], file: null,
        item: function (i) { return this._items[i - 1]; },
        items: { addComp: function (n, w, h, par, dur, fps) { var c = new CompItem(n, w, h, par, dur, fps); app.project._items.push(c); app.project.activeItem = c; return c; } },
        renderQueue: {
            _list: [],
            item: function (i) { return this._list[i - 1]; },
            items: { add: function (comp) { var r = new RQItem(comp); app.project.renderQueue._list.push(r); return r; } },
            render: function () { __log.rendered++; }
        }
    }
};
Object.defineProperty(app.project, "numItems", { get: function () { return this._items.length; } });
Object.defineProperty(app.project.renderQueue, "numItems", { get: function () { return this._list.length; } });
