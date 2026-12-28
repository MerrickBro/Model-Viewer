# Model-Viewer

3D model viewer for Windows. Double-click a model to open it, or pick it in File Explorer with the preview pane on (Alt+P).

Opens OBJ (with MTL), BLEND, GLB, GLTF, STL, FBX, PLY, DAE, 3MF, VRM, VOX, 3DS and USDZ. Opening an MTL opens the OBJ that uses it. Textures are found in the model's folder and two folders below it.

## Install

Run `Model-Viewer Installer.exe` from the [latest release](https://github.com/MerrickBro/Model-Viewer/releases/latest). If Windows still opens a type in another program, set it under Settings > Apps > Default apps > Model-Viewer.

Windows blocks previews of files downloaded from the internet. Right-click the file, Properties, tick Unblock.

## Expansions

Tick them in the installer, or later under SETTINGS. Updates keep what you picked.

| Expansion | Opens |
| --- | --- |
| Blockbench | BBMODEL, with textures and animations |
| CAD | STEP, STP |
| Roblox | RBXM, RBXMX, RBXL, RBXLX with parts, unions, standalone animation previews and asset details |
| Source games | MDL, with its VVD and VTX files beside it and textures from the `materials` folder next to `models` |
| Unity packages | UNITYPACKAGE: the models inside, with the textures their materials use |

## Updates

The app looks for a new [release](https://github.com/MerrickBro/Model-Viewer/releases) every few hours. SETTINGS decides what happens then:

- AUTOMATIC (the default): it downloads in the background and installs when you close the last window. Windows asks for permission.
- ASK: the version button at the top turns into UPDATE.
- OFF: it only looks when you click the version number.

UPDATE also works in automatic mode, for installing right away. The open model comes back afterwards.

## Moving around

| Input | Does |
| --- | --- |
| Left drag | Turn around the spot under the cursor |
| Right drag | Look around, or pan (SETTINGS) |
| Middle drag, Shift + left drag | Pan |
| Wheel | Zoom to the cursor |
| Double click | Go to that spot |
| W A S D, Q E | Fly, down and up. Shift is faster, the wheel during a right drag sets the speed |

The cube in the corner shows which way the camera faces. Click a side, edge or corner to look from there, or drag it to turn.

## Tools

| Tool | Does |
| --- | --- |
| MEASURE | Click two points for the distance, in the model's own units. It snaps to corners. |
| SLICE | Cuts the model open from the front, side or top |
| PULL APART | Moves the parts away from the middle |
| COMPARE | A second model in the other half of the window, turning with the first |
| ISOLATE | Shows only the selected part |
| ONE TEXTURE | Shows only the colors, normals, roughness or another map |
| SAVE | PNG, one full turn as GIF or MP4, or the shown parts as GLB, OBJ (zipped with its MTL and textures) or STL |

GLB keeps animations. STL is saved with Z up. Files land in Downloads.

## Keys

| Key | Does |
| --- | --- |
| Left, Right | Previous or next model in the folder |
| 1, 2, 3 | Textured, clay, wire |
| F | Fit the selected part, or the model |
| G, R, U | Grid, spin, flip up axis |
| H, Esc | Hide the selected part, clear the selection |
| M, X, T, C, I | Measure, slice, pull apart, compare, isolate |
| Space | Play or pause animation |
| P | Save PNG |
| Comma, ? | Settings, controls |
| Tab | Hide the panels |

## Roblox files

Models and places show parts and embedded unions, including standalone union assets. Places use the contents of Workspace. The viewer skips terrain and scripts. It works offline. Meshes stored on Roblox appear as outlines, and remote textures are omitted.

Open a standalone KeyframeSequence or CurveAnimation and press Space to play. The preview skeleton uses saved joint offsets when available and estimates missing ones. Blue-green marks the left side and orange marks the right. Playback approximates easing. Curve playback supports position and Euler rotation channels. Saving a preview as GLB exports the preview skeleton.

A held pose appears as a still. Facial poses show their control values. Animation references and hidden surface removal files show the asset IDs they refer to when available.

## Blender files

Read without Blender, from saves made by 2.8 or later. Mirror and armature poses are applied. Other modifiers, curves and text are not drawn, and the NOT SHOWN panel lists them.

## Build

    cd web && npm ci && npm run build
    dotnet build app/Model-Viewer.csproj -c Release -o out

The workflow builds the installer, tests it on Windows and publishes a release from `main`.
