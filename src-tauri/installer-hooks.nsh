; 插进 Tauri 安装脚本里的几段：发布者换过名字，让安装程序接上以前装的那份（#141）。
; Tauri 按「Software\发布者\Learnis」找上次装在哪。「已安装程序」里的登记只按软件名字存，
; 不管发布者叫什么都读得到，所以从那里找。旧发布者的名字也从登记里读，不写在这里。

; 这个文件比 Tauri 的定义先读到，函数里用不了它们，只能自己写一份；下面 PREINSTALL 会核对
!define PLACE_KEY "Software\unra\Learnis"
!define INSTALLED_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Learnis"

Var OldPublisher

; 界面打开之前：没有新发布者的登记，就补一份。
; 要赶在「重新安装」那一页之前，它卸载旧版时也按这份登记找位置
!define MUI_CUSTOMFUNCTION_GUIINIT FindInstalled
Function FindInstalled
  ReadRegStr $OldPublisher SHCTX "${INSTALLED_KEY}" "Publisher"
  ReadRegStr $0 SHCTX "${PLACE_KEY}" ""
  ${If} $0 == ""
    ReadRegStr $0 SHCTX "${INSTALLED_KEY}" "InstallLocation"
    ; 登记里的位置两头带引号
    StrCpy $0 $0 -1 1
    ${If} $0 != ""
      StrCpy $INSTDIR $0
      WriteRegStr SHCTX "${PLACE_KEY}" "" $0
    ${EndIf}
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  !if "${PLACE_KEY}|${INSTALLED_KEY}" != "${MANUPRODUCTKEY}|${UNINSTKEY}"
    !error "installer-hooks.nsh 里的登记位置和 tauri.conf.json 的 publisher、productName 对不上"
  !endif
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; 覆盖安装时 Tauri 不重建快捷方式，上面还是旧的应用标识，系统通知靠它认程序
  ${If} ${FileExists} "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  ${EndIf}

  ${If} $OldPublisher != ""
  ${AndIf} $OldPublisher != "${MANUFACTURER}"
    DeleteRegKey SHCTX "Software\$OldPublisher\${PRODUCTNAME}"
    DeleteRegKey /ifempty SHCTX "Software\$OldPublisher"
  ${EndIf}
!macroend
