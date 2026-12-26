Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public class W {
 [DllImport("winspool.drv",CharSet=CharSet.Unicode)] public static extern bool OpenPrinter(string n,out IntPtr h,IntPtr d);
 [DllImport("winspool.drv",CharSet=CharSet.Unicode)] public static extern bool GetJob(IntPtr h,int id,int lvl,IntPtr p,int c,out int need);
 public static string Dev(string pr,int id){ IntPtr h; int n; OpenPrinter(pr,out h,IntPtr.Zero); GetJob(h,id,2,IntPtr.Zero,0,out n); if(n==0) return "none"; IntPtr p=Marshal.AllocHGlobal(n); GetJob(h,id,2,p,n,out n);
  IntPtr d=Marshal.ReadIntPtr(p,10*IntPtr.Size); if(d==IntPtr.Zero) return "no devmode"; int f=Marshal.ReadInt32(d,72);
  return "copies="+Marshal.ReadInt16(d,86)+" colour="+Marshal.ReadInt16(d,92)+"(1=grey,2=colour) sides="+Marshal.ReadInt16(d,94)+"(1=one,2=long,3=short) paper="+Marshal.ReadInt16(d,78)+" fields=0x"+f.ToString("X"); } }
"@
Get-Printer | Where-Object Name -like 'Shop*' | ForEach-Object { $p=$_.Name; Get-PrintJob -PrinterName $p | ForEach-Object { "$p | $($_.DocumentName) | pages $($_.TotalPages) | $($_.JobStatus) | $([W]::Dev($p,$_.Id))" } }
