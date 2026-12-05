Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like '*maiseat*' } |
  Select-Object ProcessId, CommandLine |
  Format-List
