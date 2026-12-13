// test_jsx.mjs — tests the .jsx files outside After Effects.
//   1) ES3 syntax (acorn ecmaVersion 3) of the 3 scripts and of the wrapper made by ae_run.py;
//   2) a scan for APIs that do not exist in ExtendScript (JSON, forEach, map, trim()...);
//   3) pure functions (CSV/LRC/TSV parsing, times, file names);
//   4) end-to-end runs in a mocked AE (tests/ae_mock.js), through the real wrapper.
// Run:  npm install && npm test
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const SCRIPTS = {
  beatcut: path.join(root, "skills/ae-beatcut/scripts/beatcut.jsx"),
  kinetic: path.join(root, "skills/ae-kinetic-type/scripts/kinetic_typography.jsx"),
  batch: path.join(root, "skills/ae-batch-render/scripts/batch_render.jsx"),
};
const SAMPLES = path.join(root, "examples");
const MOCK = fs.readFileSync(path.join(here, "ae_mock.js"), "utf8");

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { fail++; console.log("  FALHOU  " + name + "\n        " + (e && e.stack ? e.stack.split("\n").slice(0, 3).join("\n        ") : e)); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) { throw new Error((msg || "") + " esperado " + JSON.stringify(b) + ", veio " + JSON.stringify(a)); } }
function ok(c, msg) { if (!c) { throw new Error(msg || "condition is false"); } }
function near(a, b, tol, msg) { if (Math.abs(a - b) > tol) { throw new Error((msg || "") + " esperado ~" + b + ", veio " + a); } }

function wrapperFor(script, args, resultFile) {
  const py = `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(root, "skills/ae-run-jsx/scripts"))})
from pathlib import Path
import ae_run
print(ae_run.build_wrapper(Path(${JSON.stringify(script)}), json.loads(sys.stdin.read()), Path(${JSON.stringify(resultFile)})))`;
  return execFileSync("python3", ["-c", py], { input: JSON.stringify(args), encoding: "utf8" });
}

// ---------- 1. ES3 syntax ----------
console.log("1. ES3 syntax");
for (const [k, f] of Object.entries(SCRIPTS)) {
  test(`${k}: parse ecmaVersion 3`, () => acorn.parse(fs.readFileSync(f, "utf8"), { ecmaVersion: 3 }));
}
test("ae_run.py wrapper: parses as ecmaVersion 3 (args with accents, quotes and backslashes)", () => {
  const w = wrapperFor(SCRIPTS.beatcut, { csv: "C:\\edição\\\"beats\".csv", n: [1, 2.5], o: { a: null } }, "/tmp/r.json");
  acorn.parse(w, { ecmaVersion: 3 });
});

// ---------- 2. forbidden APIs ----------
console.log("2. APIs that do not exist in ExtendScript");
const BANNED_MEMBERS = new Set(["forEach", "map", "filter", "reduce", "some", "find", "findIndex", "includes", "keys", "isArray", "bind", "now", "padStart", "startsWith", "endsWith", "repeat", "assign"]);
for (const [k, f] of Object.entries(SCRIPTS)) {
  test(`${k}: no JSON/forEach/map/trim()/Object.keys...`, () => {
    const toks = [...acorn.tokenizer(fs.readFileSync(f, "utf8"), { ecmaVersion: 3 })];
    const bad = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.type.label === "name" && t.value === "JSON") { bad.push("JSON"); }
      if (t.type.label === "." && toks[i + 1] && toks[i + 1].type.label === "name") {
        const m = toks[i + 1].value, prev = toks[i - 1] ? toks[i - 1].value : "";
        const isCall = toks[i + 2] && toks[i + 2].type.label === "(";
        if (isCall && BANNED_MEMBERS.has(m) && prev !== "api") { bad.push("." + m + "()"); }
        if (isCall && m === "trim" && prev !== "api") { bad.push(".trim()"); }
      }
    }
    eq(bad, [], "forbidden calls:");
  });
}

// ---------- 3. pure functions ----------
console.log("3. Pure functions");
function load(file) {           // loads without "app": the script only defines its namespace
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: file });
  return ctx;
}
const B = load(SCRIPTS.beatcut).BEATCUT;
const K = load(SCRIPTS.kinetic).KINETIC;
const R = load(SCRIPTS.batch).BATCHRENDER;

test("beatcut.parseBeatsCsv: header, comments, sorting and duplicates", () => {
  const b = B.parseBeatsCsv("time,strength,kind\n# c\n1.0,0.5,beat\n0.5,1,downbeat\n0.5002,1,beat\n\nabc\n2;x\n");
  eq(b, [0.5, 1, 2]);
});
test("beatcut.parseBeatsCsv: the example file has 9 beats", () => {
  eq(B.parseBeatsCsv(fs.readFileSync(path.join(SAMPLES, "beats_example.csv"), "utf8")).length, 9);
});
test("beatcut.prepareTimes: frame snap, every=2, 1-frame offset, drops times past the comp", () => {
  const t = B.prepareTimes([0.51, 1.0, 1.52, 2.0, 2.49, 30], { frameDuration: 1 / 30, compDuration: 10, every: 2, offsetFrames: 1 });
  eq(t.length, 3);
  near(t[0], 16 / 30, 1e-9); near(t[1], 47 / 30, 1e-9); near(t[2], 76 / 30, 1e-9);
});
test("kinetic.parseTime", () => { eq(K.parseTime("12.4"), 12.4); eq(K.parseTime("00:12.40"), 12.4); eq(K.parseTime("1:02:03.5"), 3723.5); ok(isNaN(K.parseTime("x"))); });
test("kinetic.parseLyrics: example LRC (skips [ti:], end = next line)", () => {
  const it = K.parseLyrics(fs.readFileSync(path.join(SAMPLES, "lyrics_example.lrc"), "utf8"));
  eq(it.length, 4);
  for (let i = 0; i < it.length; i++) { ok(it[i].end > it[i].start, "end > start on line " + i); }
  eq(it[0].end, it[1].start);
});
test("kinetic.parseLyrics: example TSV/| with start and end", () => {
  const it = K.parseLyrics(fs.readFileSync(path.join(SAMPLES, "lyrics_example.tsv"), "utf8"));
  ok(it.length >= 3, "lines: " + it.length);
  for (const x of it) { ok(x.end - x.start >= 0.5 - 1e-9 && x.text.length > 0); }
});
test("kinetic.wrap breaks with \\r without going over maxChars", () => {
  const w = K.wrap("a rather long piece of text to wrap into lines", 14);
  for (const l of w.split("\r")) { ok(l.length <= 14, "long line: " + l); }
  eq(w.replace(/\r/g, " "), "a rather long piece of text to wrap into lines");
});
test("kinetic.snapToBeats only snaps within the tolerance", () => {
  eq(K.snapToBeats(1.05, [0.5, 1.0, 1.5], 0.12), 1.0); eq(K.snapToBeats(1.25, [0.5, 1.0, 1.5], 0.12), 1.25);
});
test("batch.safeName / extensionOf", () => {
  eq(R.safeName('AL_SUB: v2/"final"'), "AL_SUB_ v2_final_");
  eq(R.extensionOf("Comp 1.mov"), ".mov"); eq(R.extensionOf("Comp 1_[#####].png"), "_[#####].png");
});
test("batch.aerenderLine builds the line with quotes and -mfr", () => {
  const l = R.aerenderLine("C:\\AE\\aerender.exe", "D:\\p\\x.aep", "AL_LIKE", "D:\\r\\AL_LIKE.mov", "High Quality with Alpha", undefined);
  ok(l.indexOf('"C:\\AE\\aerender.exe" -project "D:\\p\\x.aep" -comp "AL_LIKE"') === 0, l);
  ok(l.indexOf('-OMtemplate "High Quality with Alpha"') > 0 && l.indexOf("-RStemplate") < 0 && l.indexOf("-mfr ON") > 0, l);
});

test("the mocked AE catches a stale reference after addProperty (like the real AE)", () => {
  const ctx = aeContext(); compWithClips(ctx, []);
  const msg = vm.runInContext(`(function(){
    var l = app.project.activeItem.layers.addText("x");
    var anims = l.property("ADBE Text Properties").property("ADBE Text Animators");
    var a = anims.addProperty("ADBE Text Animator");
    var props = a.property("ADBE Text Animator Properties");
    props.addProperty("ADBE Text Opacity");
    anims.addProperty("ADBE Text Animator");            // invalidates "a" and "props"
    try { props.property("ADBE Text Opacity").setValue(0); return "no error"; } catch (e) { return String(e.message); }
  })()`, ctx);
  ok(/invalid/.test(msg), msg);
});
test("the mocked AE rejects an ease with the wrong dimension", () => {
  const ctx = aeContext(); compWithClips(ctx, []);
  const msg = vm.runInContext(`(function(){
    var s = app.project.activeItem.layers.addText("x").property("ADBE Transform Group").property("ADBE Scale");
    s.setValueAtTime(0, [100,100,100]);
    try { s.setTemporalEaseAtKey(1, [new KeyframeEase(0, 33)], [new KeyframeEase(0, 33)]); return "no error"; } catch (e) { return String(e.message); }
  })()`, ctx);
  ok(/expected 3/.test(msg), msg);
});

// ---------- 4. end to end in the mocked AE ----------
console.log("4. End to end in the mocked AE (through the ae_run.py wrapper)");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aetest-"));
function aeContext(setup) {
  const ctx = vm.createContext({ __fs: fs, __path: path, console });
  vm.runInContext(MOCK, ctx, { filename: "ae_mock.js" });
  ctx.__evalFile = (f) => { const p = f.fsName || String(f); vm.runInContext(fs.readFileSync(p, "utf8"), ctx, { filename: p }); };
  vm.runInContext("var $ = { global: this, evalFile: __evalFile };", ctx);
  if (setup) { setup(ctx); }
  return ctx;
}
function runInAE(ctx, script, args) {
  const resFile = path.join(tmp, "res_" + Math.random().toString(36).slice(2) + ".json");
  vm.runInContext(wrapperFor(script, args, resFile), ctx, { filename: "wrapper.jsx" });
  const res = JSON.parse(fs.readFileSync(resFile, "utf8"));
  eq(ctx.__log.undoOpen, 0, "undo group left open:");
  ok(ctx.$.global.AE_ARGS === undefined, "AE_ARGS was not cleared");
  return res;
}
function compWithClips(ctx, clips) {     // clips: [{name, dur, still}]
  return vm.runInContext(`(function(spec){
    var c = app.project.items.addComp("EDIT", 1920, 1080, 1, 10, 30);
    for (var i = 0; i < spec.length; i++) {
      var l = new Layer(c, spec[i].name, "av", { source: { duration: spec[i].dur, mainSource: { isStill: !!spec[i].still } } });
      l._out = spec[i].still ? 10 : spec[i].dur;
      c.layers._list.push(l); c.selectedLayers.push(l);
    }
    return c; })`, ctx)(clips);
}
const beatsCsv = path.join(SAMPLES, "beats_example.csv");

test("beatcut markers: 9 markers on the comp, times on frames", () => {
  const ctx = aeContext(); const comp = compWithClips(ctx, []);
  const r = runInAE(ctx, SCRIPTS.beatcut, { csv: beatsCsv, mode: "markers" });
  ok(r.ok, r.message); eq(r.made, 9); eq(comp.markerProperty.numKeys, 9);
  for (const k of comp.markerProperty.keys) { near(k.t * 30, Math.round(k.t * 30), 1e-6, "off frame"); }
  eq(comp.markerProperty.keys[0].v.comment, "beat 1"); eq(ctx.__log.undoGroups, ["Beatcut (markers)"]);
});
test("beatcut cut: 8 cuts with 2 videos and 1 still, in/out on the beats", () => {
  const ctx = aeContext(); const comp = compWithClips(ctx, [{ name: "A", dur: 3 }, { name: "B", dur: 1.2 }, { name: "PAINEL", dur: 0, still: true }]);
  const r = runInAE(ctx, SCRIPTS.beatcut, { csv: beatsCsv, mode: "cut" });
  ok(r.ok, r.message); eq(r.made, 8);
  const dups = comp.layers._list.filter((l) => l.name.indexOf(" #") > 0);
  eq(dups.length, 8);
  const beats = B.parseBeatsCsv(fs.readFileSync(beatsCsv, "utf8"));
  dups.sort((a, b) => a.inPoint - b.inPoint).forEach((d, i) => { near(d.inPoint, beats[i], 1 / 30 + 1e-9); near(d.outPoint, beats[i + 1], 1 / 30 + 1e-9); ok(d.enabled); });
  ok(comp.layers._list.slice(0, 3).every((l) => l.enabled === false), "originals should be turned off");
});
test("beatcut with no comp open: ok=false with a clear message (no dialog)", () => {
  const ctx = aeContext();
  const r = runInAE(ctx, SCRIPTS.beatcut, { csv: beatsCsv });
  eq(r.ok, false); ok(/composition/.test(r.message), r.message); eq(ctx.__log.alerts.length, 0);
});
test("beatcut cut with no layers selected: ok=false and undo closed", () => {
  const ctx = aeContext(); compWithClips(ctx, []);
  const r = runInAE(ctx, SCRIPTS.beatcut, { csv: beatsCsv, mode: "cut" });
  eq(r.ok, false); ok(/Select the layers/.test(r.message), r.message);
});

for (const style of ["pop", "typewriter", "slide"]) {
  test(`kinetic ${style}: new comp, 4 lines, valid eases`, () => {
    const ctx = aeContext();
    const r = runInAE(ctx, SCRIPTS.kinetic, { lyrics: path.join(SAMPLES, "lyrics_example.lrc"), style, beatsCsv,
      newComp: { name: "KINETIC_LETRA", width: 1080, height: 1920, fps: 30 } });
    ok(r.ok, r.message); eq(r.made, 4);
    const comp = ctx.app.project.activeItem; eq([comp.width, comp.height, comp.name], [1080, 1920, "KINETIC_LETRA"]);
    const texts = comp.layers._list;
    for (const l of texts) {
      ok(l.inPoint < l.outPoint);
      const tr = l.root.children["ADBE Transform Group"];
      const op = tr.children["ADBE Opacity"]; ok(op.keys.length >= 2, "opacity has no keys");
      for (const k of op.keys) { ok(k.easeIn && k.easeIn.length === 1, "opacity ease"); }
      if (style === "pop") {
        const sc = tr.children["ADBE Scale"]; eq(sc.keys.length, 3); ok(sc.keys.every((k) => k.easeIn.length === 3));
      } else {
        const anims = l.root.children["ADBE Text Properties"].children["ADBE Text Animators"];
        const a = anims.list[0]; eq(a.name, "Revelar");
        const st = a.children["ADBE Text Selectors"].list[0].children["ADBE Text Percent Start"];
        eq(st.keys.map((k) => k.v), [0, 100]);
        eq(a.children["ADBE Text Animator Properties"].children["ADBE Text Opacity"].value, 0);
        ok(("ADBE Text Position 3D" in a.children["ADBE Text Animator Properties"].children) === (style === "slide"));
      }
    }
    const doc = texts[0].root.children["Source Text"].value; eq(doc.fontSize, 110); eq(doc.justification, 2);
  });
}
test("kinetic TSV in an open comp, without newComp", () => {
  const ctx = aeContext(); compWithClips(ctx, []);
  const r = runInAE(ctx, SCRIPTS.kinetic, { lyrics: path.join(SAMPLES, "lyrics_example.tsv"), style: "slide" });
  ok(r.ok, r.message); ok(r.made >= 3);
});
test("kinetic invalid style: ok=false", () => {
  const ctx = aeContext(); compWithClips(ctx, []);
  const r = runInAE(ctx, SCRIPTS.kinetic, { lyrics: path.join(SAMPLES, "lyrics_example.lrc"), style: "bounce" });
  eq(r.ok, false); ok(/Unknown style/.test(r.message));
});

function projectWithComps(ctx) {
  vm.runInContext(`(function(projDir){
    var it = app.project._items;
    it.push(new CompItem("AL_SUB", 480, 1080, 1, 5, 30));
    it.push(new CompItem("AL_LIKE", 480, 1080, 1, 4, 30));
    it.push(new CompItem("CENA_PRINCIPAL", 1920, 1080, 1, 60, 30));
    it.push(new FolderItem("ALERTAS", [it[0], it[1]]));
    app.project.file = new File(projDir + "/brand.aep");
  })`, ctx)(tmp);
}
test("batch_render prefix AL_: 2 comps, .mov with suffix, .bat with aerender", () => {
  const ctx = aeContext(); projectWithComps(ctx);
  const out = path.join(tmp, "renders");
  const r = runInAE(ctx, SCRIPTS.batch, { select: "prefix", prefix: "AL_", outDir: out, omTemplate: "High Quality with Alpha", rsTemplate: "Best Settings", suffix: "_v01" });
  ok(r.ok, r.message); eq(r.made, 2);
  eq(r.outputs.map((p) => path.basename(p)), ["AL_SUB_v01.mov", "AL_LIKE_v01.mov"]);
  ok(fs.existsSync(out), "output folder not created");
  const bat = fs.readFileSync(r.bat, "utf8");
  ok(bat.indexOf("chcp 65001") > 0 && bat.split("\r\n").filter((l) => l.indexOf("aerender.exe") >= 0).length === 2, bat);
  ok(bat.indexOf('-RStemplate "Best Settings"') > 0);
  eq(ctx.app.project.renderQueue.numItems, 2); eq(ctx.__log.rendered, 0);
});
test("batch_render again: skips comps already queued", () => {
  const ctx = aeContext(); projectWithComps(ctx);
  runInAE(ctx, SCRIPTS.batch, { select: "prefix", prefix: "AL_", outDir: path.join(tmp, "r2"), writeBat: false });
  const r = runInAE(ctx, SCRIPTS.batch, { select: "prefix", prefix: "AL_", outDir: path.join(tmp, "r2"), writeBat: false });
  ok(r.ok); eq(r.made, 0); eq(r.skipped, ["AL_SUB", "AL_LIKE"]);
});
test("batch_render folder + PNG sequence + render=true", () => {
  const ctx = aeContext(); projectWithComps(ctx);
  const r = runInAE(ctx, SCRIPTS.batch, { select: "folder", folder: "ALERTAS", outDir: path.join(tmp, "r3"), omTemplate: "PNG Sequence", render: true, writeBat: false });
  ok(r.ok, r.message); eq(path.basename(r.outputs[0]), "AL_SUB_[#####].png"); eq(ctx.__log.rendered, 1);
});
test("batch_render missing template: the error lists the available ones", () => {
  const ctx = aeContext(); projectWithComps(ctx);
  const r = runInAE(ctx, SCRIPTS.batch, { select: "prefix", prefix: "AL_", outDir: path.join(tmp, "r4"), omTemplate: "WebM Alpha" });
  eq(r.ok, false); ok(/Available: Lossless/.test(r.message), r.message);
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
