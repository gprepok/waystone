; Waystone installer (Inno Setup 6). Built by packaging/build.py --installer, which passes:
;   AppVersion, SourceDir (PyInstaller one-folder build), IconFile, LicenseFile.
;
; Data safety (docs/PLANNING.md §6.5, rule 1): the installer only ever writes or removes files in
; the program folder. Libraries live wherever the user put them, settings and logs in the user's
; AppData; install, upgrade and uninstall never touch them.

#ifndef AppVersion
  #error AppVersion must be defined (/DAppVersion=…)
#endif

[Setup]
; Never change AppId: it identifies the app across upgrades and in "Installed apps".
AppId={{6F3C2B1E-8A4D-4F7B-9C2E-5D1A7B3E9F40}
AppName=Waystone
AppVersion={#AppVersion}
AppVerName=Waystone {#AppVersion}
AppPublisher=Waystone contributors
AppPublisherURL=https://github.com/gprepok/waystone
AppSupportURL=https://github.com/gprepok/waystone/issues
VersionInfoVersion={#AppVersion}
; Per-user install by default (no admin needed); the user may choose an all-users install.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DefaultDirName={autopf}\Waystone
DisableProgramGroupPage=yes
DefaultGroupName=Waystone
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; Detect a running Waystone (it holds this mutex) and offer to close it before upgrading.
AppMutex=WaystoneAppMutex
CloseApplications=yes
RestartApplications=no
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\Waystone.exe
UninstallDisplayName=Waystone
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
OutputBaseFilename=Waystone-{#AppVersion}-setup

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[InstallDelete]
; Upgrades: remove the previous version's program libraries so no stale files remain.
; (Program folder only; user data is never stored here.)
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#LicenseFile}"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\Waystone"; Filename: "{app}\Waystone.exe"
Name: "{autodesktop}\Waystone"; Filename: "{app}\Waystone.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Waystone.exe"; Description: "{cm:LaunchProgram,Waystone}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Only files the app itself may have created next to the program (e.g. Python bytecode caches).
Type: filesandordirs; Name: "{app}\_internal"
