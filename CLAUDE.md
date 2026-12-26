# Model-Viewer

- `web/`: the viewer page (three.js), built by `build.mjs` to one `dist/index.html`. `main.js` screen and controls, `load.js` one loader per format, `files.js` finds side files by name, `mtl.js` OBJ materials, `blend.js` raw .blend reader, `blendscene.js` .blend to three.js.
- `app/`: .NET Framework 4.8 program, so nothing extra to install. `ViewerControl.cs` holds the page in WebView2, `Program.cs` the window, `PreviewHandler.cs` the File Explorer preview (runs in prevhost.exe at low integrity, data in LocalLow).
- `app/Updater.cs`: checks the GitHub releases, downloads the installer, compares its SHA-256 with the one GitHub lists and runs it with `/UPDATED=1 /REOPEN=<model>`. In automatic mode (`update-mode` beside the browser data) it installs when the last window closes; `--as 0.0.1` pretends to be an older version for tests. The repository is public, so keep personal files and paths out of it.
- `installer.iss`: file types and preview registration, with the old values put back on uninstall. The assembly version stays 1.0.0.0 because the registration names it.
- The pane in File Explorer belongs to a second prevhost.exe of Explorer's own. Never kill prevhost.exe by name: the pane stays blank until that window closes. `StopOurs` finds ours by the browser loader it has loaded.
- `web/src/move.js` is the camera of the app window. The preview keeps three's OrbitControls and must stay as it is: the owner wants it untouched and light, so keep new features out of it and compare its picture before and after a change. `Mover.depth` finds the surface under the cursor by drawing 9 x 9 pixels of depth.
- Expansions (`web/src/ext/<id>.js`, one bundle each, sharing the page's three.js through `window.viewerKit`) are installer components. The page learns which are there from `?ext=`. A new one needs `EXPANSIONS` in `files.js`, `Expansions` in `ViewerControl.cs`, a component, file line and `Owner` case in `installer.iss`, `$all` in `tests/windows.ps1` and a README row. Setup remembers the choice; SETTINGS changes it by running the installer with `/COMPONENTS`.
- Windows keeps its own copy of a type's programs under HKCU `FileExts\<ext>\OpenWithProgids`; a type given back must be cleared there too.
- Roblox files name most meshes and images by id on Roblox's servers. They show as outlined boxes; never ask for the account cookie. `source.js` gets VVD, VTX, VMT and VTF by path through `Files.side`, which `Extra` in `ViewerControl.cs` limits to the model's own files and its game's `materials` folder.
- The file type list is in `files.js`, `ViewerControl.cs`, `installer.iss` and `tests/windows.ps1`.
- .blend addresses repeat between data blocks: always look them up through the owner (`Blend.find`).
- `tests/blend.mjs` compares the reader with numbers exported from Blender. `tests/windows.ps1` installs, opens, previews and uninstalls on the CI runner; check its `shots` in the artifact.
- `VERSION` is major.minor; the patch is the commit count since it changed. A push to `main` publishes a release.
- Section headers `// --== NAME ==--`, one-line `// -= What it does =-` above functions, no other comments. UI text is upper case.
