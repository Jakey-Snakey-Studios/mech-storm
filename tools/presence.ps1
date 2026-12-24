# Is Jacob at the laptop? Every 2 s prints: <seconds since the last key or mouse input> <1 if a visible browser window shows a studio game, else 0>. Titles are only matched here, never printed.
param([int]$Parent)
$src = @'
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class Here {
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint cb; public uint t; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII p);
  [DllImport("kernel32.dll")] static extern uint GetTickCount();
  delegate bool CB(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(CB c, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public static uint Idle() { var l = new LII(); l.cb = 8; if (!GetLastInputInfo(ref l)) return 0; return unchecked(GetTickCount() - l.t) / 1000; }
  public static List<string> Titles() { var o = new List<string>(); EnumWindows((h, l) => { if (IsWindowVisible(h)) { var c = new StringBuilder(64); GetClassName(h, c, 64); if (c.ToString().StartsWith("Chrome_WidgetWin")) { var s = new StringBuilder(300); GetWindowText(h, s, 300); if (s.Length > 0) o.Add(s.ToString()); } } return true; }, IntPtr.Zero); return o; }
}
'@
Add-Type -TypeDefinition $src
$games = "^(Bunker Zero|Crumple Zone|Dead Man.s Hand|Demo Blaster|Erebus|Gun Range|Jakey Snakey Studios|Knuckle Row|Major Invasion|Mech Storm|Nobody Leaves Hollis Street|Scrap Dome|Slam Squad|Snakey Quest|Steel Badge|Storm Talon|Void Ace|Webcam Bowling|Wreck Rally)\b.*(Edge|Chrome)$"
while (Get-Process -Id $Parent -ErrorAction SilentlyContinue) {
  $g = 0; foreach ($t in [Here]::Titles()) { if ($t -match $games) { $g = 1 } }
  [Console]::Out.WriteLine("$([Here]::Idle()) $g"); [Console]::Out.Flush(); Start-Sleep 2
}
