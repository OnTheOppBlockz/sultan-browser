; Takes Sultan out of the Windows list of browsers when it is removed for good (not when it only updates itself)
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\SultanHTML"
    DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Sultan"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Sultan"
  ${endIf}
!macroend
