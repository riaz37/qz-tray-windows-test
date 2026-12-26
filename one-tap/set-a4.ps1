param($name)
# What "Printing preferences" in Windows does: the paper of this user, which programs read.
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public class A4 {
 [DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool OpenPrinter(string n,out IntPtr h,IntPtr d);
 [DllImport("winspool.drv",CharSet=CharSet.Unicode)] static extern int DocumentProperties(IntPtr w,IntPtr h,string n,IntPtr o,IntPtr i,int m);
 [DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool SetPrinter(IntPtr h,int l,IntPtr p,int c);
 public static string Set(string n){ IntPtr h; if(!OpenPrinter(n,out h,IntPtr.Zero)) return "no printer"; int z=DocumentProperties(IntPtr.Zero,h,n,IntPtr.Zero,IntPtr.Zero,0); IntPtr d=Marshal.AllocHGlobal(z);
  DocumentProperties(IntPtr.Zero,h,n,d,IntPtr.Zero,2); Marshal.WriteInt16(d,78,9); Marshal.WriteInt32(d,72,(Marshal.ReadInt32(d,72)|2)&~0xC); DocumentProperties(IntPtr.Zero,h,n,d,d,10);
  IntPtr p=Marshal.AllocHGlobal(IntPtr.Size); Marshal.WriteIntPtr(p,d); return "set for this user: "+SetPrinter(h,9,p,0)+" paper="+Marshal.ReadInt16(d,78); } }
"@
[A4]::Set($name)
