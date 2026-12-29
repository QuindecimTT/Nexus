; Per-user installer: no administrator approval, nothing outside the user's own folders.
Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\NexusDashboard"
Name "Nexus"
OutFile "release\Nexus-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Nexus Dashboard"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 16
BrandingText "Nexus"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Nexus"
VIAddVersionKey "FileDescription" "Nexus dashboard setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" ""
!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Nexus.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Nexus now"
!define MUI_WELCOMEPAGE_TITLE "Install Nexus"
!define MUI_WELCOMEPAGE_TEXT "This puts Nexus on your computer, with a shortcut on your desktop and in the Start menu.$\r$\n$\r$\nClick Install to continue."
; Opened by Nexus itself to update: there is nothing to ask.
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function SkipWhenUpdating
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/UPDATE" $R1
  IfErrors +2 0
  Abort
FunctionEnd

; Nexus needs a moment to close after it opens this setup, so wait up to 20 seconds before asking.
!macro NOT_RUNNING
  retry:
  StrCpy $1 0
  again:
  IfFileExists "$INSTDIR\Nexus.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\Nexus.exe" a
  IfErrors 0 close
  IntOp $1 $1 + 1
  IntCmp $1 40 ask 0 ask
  DetailPrint "Waiting for Nexus to close..."
  Sleep 500
  Goto again
  ask:
  MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "Nexus is open. Close it, then click Retry." /SD IDCANCEL IDRETRY retry
  Abort
  close:
  FileClose $0
  free:
!macroend

Section
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "Nexus needs 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  SetShellVarContext current
  !insertmacro NOT_RUNNING
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "release\win-unpacked\*"
  WriteUninstaller "$INSTDIR\Uninstall Nexus.exe"
  CreateShortcut "$DESKTOP\Nexus.lnk" "$INSTDIR\Nexus.exe"
  CreateShortcut "$SMPROGRAMS\Nexus.lnk" "$INSTDIR\Nexus.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Nexus"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Nexus.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall Nexus.exe"'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

; Leaves the library folder and settings alone: those are the user's own files.
Section "Uninstall"
  SetShellVarContext current
  !insertmacro NOT_RUNNING
  Delete "$DESKTOP\Nexus.lnk"
  Delete "$SMPROGRAMS\Nexus.lnk"
  DeleteRegKey HKCU "${KEY}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.nexus.dashboard"
  RMDir /r "$INSTDIR"
SectionEnd
