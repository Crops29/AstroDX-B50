using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Collections.Generic;

// One generic credential per Windows user, persisted on this machine only.
internal sealed class FishBinding {
    const uint Generic=1, LocalMachine=2;
    const int NotFound=1168;
    readonly string target;
    internal FishBinding() { target="AstroDX-B50/DivingFish/Import-Token"; }
#if BINDING_TEST
    internal FishBinding(string unique) {target="AstroDX-B50/Test/"+unique;}
#endif
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    struct Credential {
        public uint Flags,Type;
        public string TargetName,Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME Modified;
        public uint Size;
        public IntPtr Blob;
        public uint Persist,AttributeCount;
        public IntPtr Attributes;
        public string Alias,User;
    }
    [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool CredWriteW(ref Credential c,uint flags);
    [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool CredReadW(string name,uint type,uint flags,out IntPtr p);
    [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool CredDeleteW(string name,uint type,uint flags);
    [DllImport("advapi32.dll")]
    static extern void CredFree(IntPtr p);
    internal string Read() {
        IntPtr p;
        if(!CredReadW(target,Generic,0,out p)) {
            if(Marshal.GetLastWin32Error()==NotFound)return null;
            throw new IOException("无法访问当前 Windows 用户的凭据管理器。");
        }
        try {
            var c=(Credential)Marshal.PtrToStructure(p,typeof(Credential));
            if(c.Size==0 || c.Size>2048 || c.Size%2!=0 || c.Blob==IntPtr.Zero)
                throw new IOException("本机保存的令牌无效，请重新绑定。");
            return Marshal.PtrToStringUni(c.Blob,(int)c.Size/2);
        } finally { CredFree(p); }
    }
    internal void Remove() {
        if(!CredDeleteW(target,Generic,0) && Marshal.GetLastWin32Error()!=NotFound)
            throw new IOException("删除凭据失败，请在 Windows 凭据管理器中删除 AstroDX-B50 对应的水鱼凭据。");
    }
    void Store(string key) {
        if(String.IsNullOrEmpty(key)||key.Length>1024) throw new IOException("令牌长度无效。");
        var c=new Credential {TargetName=target,Type=Generic,User="Diving Fish",Persist=LocalMachine,
            Size=(uint)(key.Length*2),Blob=Marshal.StringToCoTaskMemUni(key)};
        try {
            if(!CredWriteW(ref c,0)) throw new IOException("Windows 凭据管理器未能保存令牌。");
        } finally { Marshal.ZeroFreeCoTaskMemUnicode(c.Blob); }
    }
    internal async Task<byte[]> Fetch(bool rebind,Func<string> ask,Func<string,Task<byte[]>> get) {
        string previous=rebind?null:Read();
        string token=previous??ask();
        if(token==null)return null;
        byte[] data=await get(token);
        // Return only the records to the embedded UI, never profile fields or the token.
        byte[] clean;
        try {
            var js=new JavaScriptSerializer {MaxJsonLength=12582912,RecursionLimit=30};
            var reply=js.DeserializeObject(Encoding.UTF8.GetString(data).TrimStart('\uFEFF')) as Dictionary<string,object>;
            object records;
            if(reply==null || !reply.TryGetValue("records",out records) || !(records is object[]) ||
                (reply.ContainsKey("status") && Convert.ToString(reply["status"])=="error"))
                throw new FormatException();
            var safe=new List<Dictionary<string,object>>();
            var fields=new[]{"song_id","title","type","level_index","level_label","achievements","dxScore","dx_score","fc"};
            foreach(object item in (object[])records) {
                var row=item as Dictionary<string,object>;
                if(row==null)throw new FormatException();
                var filtered=new Dictionary<string,object>();
                foreach(string field in fields)if(row.ContainsKey(field))filtered[field]=row[field];
                safe.Add(filtered);
            }
            clean=Encoding.UTF8.GetBytes(js.Serialize(new {records=safe}));
        } catch { throw new InvalidDataException("水鱼返回的成绩格式异常，绑定没有改变。"); }
        if(previous==null)Store(token);
        return clean;
    }
}
