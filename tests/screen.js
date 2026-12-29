// What is really on the screen, taskbar and all. On Windows, NEXUS_SHOTS_IN_LOG also prints it as base64.
const { execFileSync } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path');
exports.grab = (name) => {
  if (process.platform !== 'win32') return;
  const f = path.join(os.tmpdir(), name + '.jpg');
  execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $i.Save('${f}',[System.Drawing.Imaging.ImageFormat]::Jpeg)`]);
  if (process.env.NEXUS_SHOTS_IN_LOG) console.log(`@@SHOT ${name} ${fs.readFileSync(f).toString('base64')}`);
};
