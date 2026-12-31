# Third-party notices

DeskCalendar is distributed under the [MIT license](https://opensource.org/license/mit). The Windows ZIP contains the project's own license in `LICENSE-DeskCalendar.txt`. The dependencies and conference data retain their respective notices.

## Windows runtime

| Component | Purpose | License file in the extracted Windows folder |
| --- | --- | --- |
| [Electron](https://github.com/electron/electron) | Desktop runtime | `LICENSE` |
| Chromium and bundled components | Rendering and runtime libraries | `LICENSES.chromium.html` |
| [Koffi](https://koffi.dev/) and its Windows x64 binary | Desktop window integration | `licenses/koffi.txt` |
| Node.js native headers bundled with Koffi | Native module interface | `licenses/node-addon-api.txt`, `licenses/node-api-headers.txt` |
| [js-yaml](https://github.com/nodeca/js-yaml) | Reading the conference feed | `licenses/js-yaml.txt` |
| [argparse](https://github.com/nodeca/argparse) | Dependency of js-yaml | `licenses/argparse.txt` |

## Conference data

The bundled snapshot in `assets/ddl-snapshot.json` and the optional online updates are derived from [CCF-Deadlines](https://github.com/ccfddl/ccf-deadlines). DeskCalendar filters the [public feed](https://ccfddl.com/conference/allconf.yml) to selected conferences, converts dates to timestamps, and displays deadlines in Beijing time. Please check the official conference website before submitting.

[Upstream license](https://github.com/ccfddl/ccf-deadlines/blob/main/LICENSE)

```text
MIT License

Copyright (c) 2021 CCFDDL

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
