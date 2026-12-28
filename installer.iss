; --== MODEL-VIEWER INSTALLER (INNO SETUP) ==--
; Build: ISCC /DAppVersion=1.0.0 installer.iss  (expects the built app in pkg)

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define Clsid "{8D0F9C57-3B0E-4E0B-9B53-6A1F7C2E4D90}"
#define HostId "{2C5B7E31-94D6-4F0A-8B1E-D3A65F0C7B12}"
#define Classes "Software\Classes"

[Setup]
AppId={{A2E9C6B4-71D3-4C58-9F0E-5B8D1C3E7A46}
AppName=Model-Viewer
AppVersion={#AppVersion}
AppVerName=Model-Viewer {#AppVersion}
AppPublisher=MerrickBro
DefaultDirName={autopf}\Model-Viewer
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=.
OutputBaseFilename=Model-Viewer Installer
SetupIconFile=assets\icon.ico
UninstallDisplayIcon={app}\Model-Viewer.exe
UninstallDisplayName=Model-Viewer
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
ChangesAssociations=yes

[Tasks]
Name: "assoc"; Description: "Open 3D models with Model-Viewer"
Name: "assoc\blend"; Description: "Blender files (.blend) too"
Name: "desktopicon"; Description: "Add a desktop shortcut"; Flags: unchecked

[Types]
Name: "pick"; Description: "Pick expansions"; Flags: iscustom

[Components]
Name: "main"; Description: "Model-Viewer"; Types: pick; Flags: fixed
Name: "blockbench"; Description: "Blockbench expansion (BBMODEL)"
Name: "cad"; Description: "CAD expansion (STEP, STP)"
Name: "roblox"; Description: "Roblox expansion (RBXM, RBXMX, RBXL, RBXLX)"
Name: "source"; Description: "Source games expansion (MDL)"
Name: "unity"; Description: "Unity package expansion (UNITYPACKAGE)"

[InstallDelete]
Type: filesandordirs; Name: "{app}\ui\ext"

[Files]
Source: "pkg\*"; DestDir: "{app}"; Excludes: "\ui\ext"; Components: main; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "pkg\ui\ext\blockbench.js"; DestDir: "{app}\ui\ext"; Components: blockbench; Flags: ignoreversion
Source: "pkg\ui\ext\cad.*"; DestDir: "{app}\ui\ext"; Components: cad; Flags: ignoreversion
Source: "pkg\ui\ext\occt-import-js.wasm"; DestDir: "{app}\ui\ext"; Components: cad; Flags: ignoreversion
Source: "pkg\ui\ext\roblox.js"; DestDir: "{app}\ui\ext"; Components: roblox; Flags: ignoreversion
Source: "pkg\ui\ext\source.js"; DestDir: "{app}\ui\ext"; Components: source; Flags: ignoreversion
Source: "pkg\ui\ext\unity.js"; DestDir: "{app}\ui\ext"; Components: unity; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Model-Viewer"; Filename: "{app}\Model-Viewer.exe"
Name: "{autodesktop}\Model-Viewer"; Filename: "{app}\Model-Viewer.exe"; Tasks: desktopicon

[Registry]
; --== FILE TYPE ==--
Root: HKLM; Subkey: "{#Classes}\ModelViewer.File"; ValueType: string; ValueData: "3D Model"; Flags: uninsdeletekey
Root: HKLM; Subkey: "{#Classes}\ModelViewer.File\DefaultIcon"; ValueType: string; ValueData: """{app}\Model-Viewer.exe"",0"
Root: HKLM; Subkey: "{#Classes}\ModelViewer.File\shell\open\command"; ValueType: string; ValueData: """{app}\Model-Viewer.exe"" ""%1"""
Root: HKLM; Subkey: "{#Classes}\ModelViewer.File\shellex\{{8895b1c6-b41f-4c1c-a562-0d564250836f}"; ValueType: string; ValueData: "{{#Clsid}"

; --== DEFAULT APPS PAGE ==--
Root: HKLM; Subkey: "Software\MerrickBro"; Flags: uninsdeletekeyifempty
Root: HKLM; Subkey: "Software\MerrickBro\Model-Viewer"; Flags: uninsdeletekey
Root: HKLM; Subkey: "Software\MerrickBro\Model-Viewer\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Model-Viewer"
Root: HKLM; Subkey: "Software\MerrickBro\Model-Viewer\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "3D model viewer"
Root: HKLM; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Model-Viewer"; ValueData: "Software\MerrickBro\Model-Viewer\Capabilities"; Flags: uninsdeletevalue

; --== PREVIEW HANDLER ==--
Root: HKLM; Subkey: "{#Classes}\AppID\{{#HostId}"; ValueType: expandsz; ValueName: "DllSurrogate"; ValueData: "%SystemRoot%\system32\prevhost.exe"; Flags: uninsdeletekey
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}"; ValueType: string; ValueData: "Model-Viewer Preview"; Flags: uninsdeletekey
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}"; ValueType: string; ValueName: "AppID"; ValueData: "{{#HostId}"
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}\InprocServer32"; ValueType: string; ValueData: "mscoree.dll"
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}\InprocServer32"; ValueType: string; ValueName: "ThreadingModel"; ValueData: "Apartment"
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}\InprocServer32"; ValueType: string; ValueName: "Class"; ValueData: "ModelViewer.PreviewHandler"
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}\InprocServer32"; ValueType: string; ValueName: "Assembly"; ValueData: "Model-Viewer, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null"
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}\InprocServer32"; ValueType: string; ValueName: "RuntimeVersion"; ValueData: "v4.0.30319"
Root: HKLM; Subkey: "{#Classes}\CLSID\{{#Clsid}\InprocServer32"; ValueType: string; ValueName: "CodeBase"; ValueData: "{code:CodeBase}"
Root: HKLM; Subkey: "Software\Microsoft\Windows\CurrentVersion\PreviewHandlers"; ValueType: string; ValueName: "{{#Clsid}"; ValueData: "Model-Viewer Preview"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\Model-Viewer.exe"; Parameters: "{code:Reopen}"; Flags: nowait runasoriginaluser; Check: Updated
Filename: "ms-settings:defaultapps?registeredAppMachine=Model-Viewer"; Description: "Pick which files open with Model-Viewer"; Flags: shellexec nowait postinstall skipifsilent unchecked

[Code]
const
  Kinds = 'obj,mtl,blend,glb,gltf,stl,fbx,ply,dae,3mf,vrm,vox,3ds,usdz,bbmodel,step,stp,rbxm,rbxmx,rbxl,rbxlx,mdl,unitypackage';
  Prev = 'Software\MerrickBro\Model-Viewer\Previous';
  Mine = 'ModelViewer.File';

// -= Started by the app's own update button =-
function Updated(): Boolean;
begin
  Result := ExpandConstant('{param:updated|0}') = '1';
end;

function Reopen(Param: String): String;
begin
  Result := ExpandConstant('{param:reopen|}');
  if Result <> '' then
    Result := '"' + Result + '"';
end;

function CodeBase(Param: String): String;
begin
  Result := ExpandConstant('{app}\Model-Viewer.exe');
  StringChangeEx(Result, '\', '/', True);
  Result := 'file:///' + Result;
end;

// -= Close the app and our preview helper, not the one File Explorer draws its pane with =-
procedure StopOurs();
var
  Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM Model-Viewer.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /FI "IMAGENAME eq prevhost.exe" /FI "MODULES eq WebView2Loader.dll"', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopOurs();
  Result := '';
end;

// -= Set a class default and remember what was there =-
procedure Take(Key, Value: String);
var
  Old: String;
begin
  Old := '';
  RegQueryStringValue(HKLM, 'Software\Classes\' + Key, '', Old);
  if CompareText(Old, Value) <> 0 then
    RegWriteStringValue(HKLM, Prev, Key, Old);
  RegWriteStringValue(HKLM, 'Software\Classes\' + Key, '', Value);
end;

// -= Put the old class default back =-
procedure Give(Key, Value: String);
var
  Now, Old: String;
begin
  if not RegQueryStringValue(HKLM, 'Software\Classes\' + Key, '', Now) then
    exit;
  if CompareText(Now, Value) <> 0 then
    exit;
  Old := '';
  RegQueryStringValue(HKLM, Prev, Key, Old);
  if Old <> '' then
    RegWriteStringValue(HKLM, 'Software\Classes\' + Key, '', Old)
  else
    RegDeleteValue(HKLM, 'Software\Classes\' + Key, '');
  RegDeleteKeyIfEmpty(HKLM, 'Software\Classes\' + Key);
end;

// -= The expansion a type belongs to =-
function Owner(Ext: String): String;
begin
  Result := 'main';
  if Ext = '.bbmodel' then Result := 'blockbench';
  if (Ext = '.step') or (Ext = '.stp') then Result := 'cad';
  if (Ext = '.rbxm') or (Ext = '.rbxmx') or (Ext = '.rbxl') or (Ext = '.rbxlx') then Result := 'roblox';
  if Ext = '.mdl' then Result := 'source';
  if Ext = '.unitypackage' then Result := 'unity';
end;

// -= Every file type: double click and preview =-
procedure EachKind(Install: Boolean);
var
  Left, Ext, Shell: String;
  P: Integer;
  Want: Boolean;
begin
  Left := Kinds + ',';
  while Left <> '' do
  begin
    P := Pos(',', Left);
    Ext := '.' + Copy(Left, 1, P - 1);
    Delete(Left, 1, P);
    Shell := '\shellex\{8895b1c6-b41f-4c1c-a562-0d564250836f}';
    Want := Install;
    if Want then
      Want := WizardIsComponentSelected(Owner(Ext));
    if Want then
    begin
      RegWriteStringValue(HKLM, 'Software\Classes\' + Ext + '\OpenWithProgids', Mine, '');
      RegWriteStringValue(HKLM, 'Software\MerrickBro\Model-Viewer\Capabilities\FileAssociations', Ext, Mine);
      Take(Ext + Shell, '{#Clsid}');
      Take('SystemFileAssociations\' + Ext + Shell, '{#Clsid}');
      if WizardIsTaskSelected('assoc') and ((Ext <> '.blend') or WizardIsTaskSelected('assoc\blend')) then
        Take(Ext, Mine)
      else
        Give(Ext, Mine);
    end
    else
    begin
      Give(Ext + Shell, '{#Clsid}');
      Give('SystemFileAssociations\' + Ext + Shell, '{#Clsid}');
      Give(Ext, Mine);
      RegDeleteValue(HKLM, 'Software\Classes\' + Ext + '\OpenWithProgids', Mine);
      RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\' + Ext + '\OpenWithProgids', Mine);
      RegDeleteKeyIfEmpty(HKLM, 'Software\Classes\' + Ext + '\OpenWithProgids');
      RegDeleteKeyIfEmpty(HKLM, 'Software\Classes\' + Ext + '\shellex');
      RegDeleteKeyIfEmpty(HKLM, 'Software\Classes\SystemFileAssociations\' + Ext + '\shellex');
      RegDeleteKeyIfEmpty(HKLM, 'Software\Classes\SystemFileAssociations\' + Ext);
      RegDeleteKeyIfEmpty(HKLM, 'Software\Classes\' + Ext);
      RegDeleteValue(HKLM, 'Software\MerrickBro\Model-Viewer\Capabilities\FileAssociations', Ext);
    end;
  end;
end;

procedure CurStepChanged(Step: TSetupStep);
begin
  if Step = ssPostInstall then
    EachKind(True);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usUninstall then
  begin
    StopOurs();
    EachKind(False);
  end;
end;
