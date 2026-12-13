# ExtendScript = ECMAScript 3 (+ Adobe extras)

| Does not exist | Use instead |
|---|---|
| `JSON.stringify/parse` | your own serializer (see `__aeStringify` in ae_run.py) or `eval("(" + txt + ")")`, only for text you generated yourself |
| `arr.indexOf(x)` | a `for` loop (a `contains` helper) |
| `forEach/map/filter/reduce` | a `for` loop |
| `str.trim()` | `String(s).replace(/^\s+|\s+$/g, "")` |
| `let`, `const`, `=>`, template strings, classes, destructuring | `var`, `function`, string concatenation |
| `Object.keys` | `for (var k in o) if (o.hasOwnProperty(k))` |
| trailing comma in an object or array literal | remove it (it breaks in ES3) |

ExtendScript extras that do exist: `$.global`, `$.evalFile(file)`, `$.writeln` (ESTK / VS Code console), `File`, `Folder`, `File.encoding = "UTF-8"`, `file.lineFeed = "Windows"`, `Folder.appPackage` (AE's Support Files folder), `alert`, `confirm`.

Common errors in AE:
- "Object is invalid": a reference stored before `addProperty`.
- "Value out of range" on inPoint/outPoint: set the side that does not cross first.
- The script "does nothing" when run by an agent: an `alert` or dialog is waiting for a click.
