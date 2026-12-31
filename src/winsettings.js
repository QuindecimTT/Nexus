// The pages of Windows Settings, so they are found by name like in the search of Windows: name, address, other words.
export const PAGES = `Display|display|screen brightness resolution scale monitor hdr
Night light|nightlight|blue warm screen
Graphics settings|display-advancedgraphics|gpu performance game
Sound settings|sound|speakers volume output input microphone audio
Volume mixer|apps-volume|sound app audio
Notification settings|notifications|do not disturb banners
Focus|quiethours|do not disturb assist
Power and battery|powersleep|sleep energy screen off
Storage settings|storagesense|disk space clean drive
Multitasking|multitasking|snap windows alt tab desktops
Remote desktop|remotedesktop|connect
Clipboard settings|clipboard|copy history paste
About this computer|about|specs system info name version windows device
Bluetooth settings|bluetooth|devices pair headphones
Printers and scanners|printers|print
Mouse settings|mousetouchpad|pointer speed scroll
Touchpad|devices-touchpad|gestures
Typing|typing|keyboard autocorrect spelling
Pen settings|pen|ink
AutoPlay|autoplay|usb drive
USB settings|usb|devices
Network status|network-status|internet connection
Wi-Fi settings|network-wifi|internet wireless
Ethernet|network-ethernet|internet cable
VPN|network-vpn|private network
Mobile hotspot|network-mobilehotspot|share internet
Airplane mode|network-airplanemode|offline
Proxy|network-proxy|internet
Personalization|personalization|theme look
Background settings|personalization-background|wallpaper desktop
Color settings|colors|dark mode light accent
Themes|themes|look cursor
Lock screen|lockscreen|screensaver
Start settings|personalization-start|menu
Taskbar settings|taskbar|hide icons
Fonts|fonts|typeface
Installed apps|appsfeatures|uninstall remove programs add
Default apps|defaultapps|browser open with
Startup apps|startupapps|autostart boot
Optional features|optionalfeatures|windows add
Your account|yourinfo|picture user
Sign-in options|signinoptions|password pin hello fingerprint face
Email and accounts|emailandaccounts|mail
Family and other users|otherusers|account add
Windows backup|backup|sync
Date and time|dateandtime|clock zone
Language and region|regionlanguage|keyboard layout country
Speech|speech|voice microphone
Game Bar|gaming-gamebar|xbox controller
Captures|gaming-gamedvr|record game screen
Game Mode|gaming-gamemode|performance
Text size|easeofaccess-display|accessibility bigger
Mouse pointer and touch|easeofaccess-mousepointer|cursor size color
Magnifier|easeofaccess-magnifier|zoom accessibility
Color filters|easeofaccess-colorfilter|accessibility color blind
Contrast themes|easeofaccess-highcontrast|accessibility
Narrator|easeofaccess-narrator|screen reader accessibility
Captions|easeofaccess-closedcaptioning|subtitles accessibility
Keyboard accessibility|easeofaccess-keyboard|sticky keys
Privacy settings|privacy|permissions
Location|privacy-location|gps permission
Camera permissions|privacy-webcam|webcam
Microphone permissions|privacy-microphone|mic
Windows Update|windowsupdate|updates version
Update history|windowsupdate-history|installed
Windows Security|windowsdefender|virus antivirus firewall defender
Recovery|recovery|reset pc
Troubleshoot|troubleshoot|fix problem
Activation|activation|product key license
For developers|developers|developer mode`.split('\n').map((l) => l.split('|'));
