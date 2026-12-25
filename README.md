# Model-Viewer

3D model viewer for Windows. Double-click a model to open it, or pick it in File Explorer with the preview pane on (Alt+P).

Opens OBJ (with MTL), BLEND, GLB, GLTF, STL, FBX, PLY, DAE and 3MF. Opening an MTL opens the OBJ that uses it. Textures are found in the model's folder and two folders below it.

## Install

Run `Model-Viewer Installer.exe` from the [latest release](https://github.com/MerrickBro/Model-Viewer/releases/latest). If Windows still opens a type in another program, set it under Settings > Apps > Default apps > Model-Viewer.

Windows blocks previews of files downloaded from the internet. Right-click the file, Properties, tick Unblock.

## Updates

The app looks for a new [release](https://github.com/MerrickBro/Model-Viewer/releases) every few hours. When there is one, the version button at the top turns into UPDATE. Click it to install; the open model comes back afterwards. Clicking the version number checks right away.

## Keys

| Key | Does |
| --- | --- |
| Left, Right | Previous or next model in the folder |
| 1, 2, 3 | Textured, clay, wire |
| F | Fit |
| G, R, U | Grid, spin, flip up axis |
| H, Esc | Hide the selected part, clear the selection |
| Space | Play or pause animation |
| S | Save PNG |
| Tab | Hide the panels |

## Blender files

Read without Blender, from saves made by 2.8 or later. Mirror and armature poses are applied. Other modifiers, curves and text are not drawn, and the NOT SHOWN panel lists them.

## Build

    cd web && npm ci && npm run build
    dotnet build app/Model-Viewer.csproj -c Release -o out

The workflow builds the installer, tests it on Windows and publishes a release from `main`.
