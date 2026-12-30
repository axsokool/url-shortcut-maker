; Register "Create URL Shortcut" in the Explorer right-click menu:
; - on a folder background (uses %V, the folder being viewed)
; - on a folder itself (uses %1, the folder clicked)
!macro customInstall
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\CreateURLShortcut" "" "Create URL Shortcut"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\CreateURLShortcut" "Icon" "$INSTDIR\URL Shortcut Maker.exe"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\CreateURLShortcut\command" "" '"$INSTDIR\URL Shortcut Maker.exe" "%V"'
  WriteRegStr HKCU "Software\Classes\Directory\shell\CreateURLShortcut" "" "Create URL Shortcut"
  WriteRegStr HKCU "Software\Classes\Directory\shell\CreateURLShortcut" "Icon" "$INSTDIR\URL Shortcut Maker.exe"
  WriteRegStr HKCU "Software\Classes\Directory\shell\CreateURLShortcut\command" "" '"$INSTDIR\URL Shortcut Maker.exe" "%1"'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\CreateURLShortcut"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\CreateURLShortcut"
!macroend
