using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// A write is bound to a file chosen in a native dialog. The renderer never supplies paths.
internal sealed class CacheFile {
    internal readonly string Name;
    internal readonly byte[] Before;
    internal readonly string Session = Guid.NewGuid().ToString("N");
    internal const int Limit = 32*1024*1024;
    internal bool CanReplace { get { return Path.GetFileName(Name).Equals("cache",StringComparison.OrdinalIgnoreCase); } }
    internal CacheFile(string file) {
        Name = Path.GetFullPath(file);
        Before = Read(Name);
    }
    static byte[] Read(string path) {
        using(var input = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)) {
            if(input.Length==0 || input.Length>Limit) throw new IOException("请选择有效的 cache，最大 32 MB。");
            var data = new byte[(int)input.Length];
            for(int n=0,k;n<data.Length;n+=k){
                k=input.Read(data,n,data.Length-n);
                if(k==0) throw new EndOfStreamException();
            }
            return data;
        }
    }
    internal void Check() {
        if (!Before.SequenceEqual(Read(Name))) throw new IOException("原存档在预览后发生了变化。请重新选择 cache 并核对合并结果。");
    }
    static void WriteNew(string path,byte[] data) {
        if(data.Length==0 || data.Length>Limit) throw new IOException("输出文件大小不正确。");
        using(var output=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
            output.Write(data,0,data.Length);
            output.Flush(true);
        }
        if(!Read(path).SequenceEqual(data)) throw new IOException("新文件校验失败，请检查磁盘空间。");
    }
    internal void CopyTo(string path,byte[] data) {
        if(File.Exists(path)) throw new IOException("该文件已存在。请选择一个空文件夹或使用其他文件名。");
        WriteNew(path,data);
    }
    internal string Replace(byte[] data) {
        if(!CanReplace || (File.GetAttributes(Name) & FileAttributes.ReparsePoint)!=0)
            throw new IOException("只允许写回原始 cache 文件，请选择另存副本。");
        Check();
        string dir = Path.GetDirectoryName(Name);
        string folder = Path.Combine(dir,"ScoreBackups");
        Directory.CreateDirectory(folder);
        if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0) throw new IOException("请选择另存副本，备份文件夹不能是链接。");
        string id=DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+"-"+Session.Substring(0,6);
        string backup=Path.Combine(folder,"cache-before-"+id);
        string stage=Path.Combine(dir,".merge-"+Guid.NewGuid().ToString("N")+".tmp");
        WriteNew(backup,Before);
        try {
            WriteNew(stage,data);
            Check();
            File.Replace(stage,Name,null);
            try {
                if(!Read(Name).SequenceEqual(data)) throw new IOException();
            } catch {
                try {
                    WriteNew(stage,Before);
                    File.Replace(stage,Name,null);
                    Check();
                } catch {
                    throw new IOException("写入后无法确认文件状态，请用这份备份恢复原存档。\n"+backup);
                }
                throw new IOException("写入校验失败，已恢复原存档。");
            }
            return backup;
        } finally {
            try { if(File.Exists(stage)) File.Delete(stage); } catch(IOException) {}
        }
    }
}

internal sealed partial class ScoreWindow {
    CacheFile current, editing;
    readonly FishBinding binding=new FishBinding();
    bool working;
    void SendBinding() {
        try { Send(binding.Read()==null?"binding:0":"binding:1"); }
        catch(IOException) { Send("binding:unknown"); }
    }
    void Send(string s) {
        if(!IsDisposed && view.CoreWebView2!=null && view.CoreWebView2.Source==Home)
            view.CoreWebView2.PostWebMessageAsString(s);
    }
    void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs args) {
        if(args.Source!=Home || IsDisposed || working) return;
        string message;
        try { message=args.TryGetWebMessageAsString(); } catch { return; }
        if(String.IsNullOrEmpty(message) || message.Length>45*1024*1024) return;
        working=true;
        BeginInvoke(new Action(async delegate {
            try { await HandleCommand(message); }
            catch (Exception e) { Send("error:"+e.Message); }
            finally { working=false; }
        }));
    }
    async Task HandleCommand(string command) {
        if(command=="forget") { current=null; return; }
        if(command=="forgetEdit") { editing=null; return; }
        if(command=="cache" || command=="edit") {
            using(var pick=new OpenFileDialog {Title="选择 AstroDX 的 cache 文件",Filter="所有文件 (*.*)|*.*",RestoreDirectory=true}) {
                if(pick.ShowDialog(this)!=DialogResult.OK) {Send("cancel");return;}
                var selected=new CacheFile(pick.FileName);
                if(command=="edit") editing=selected; else current=selected;
                Send(command+":"+selected.Session+":"+(selected.CanReplace && command=="cache"?"1":"0")+":"+Path.GetFileName(selected.Name)+":"+Convert.ToBase64String(selected.Before));
            }
            return;
        }
        if(command=="unbind") {
            if(MessageBox.Show(this,"删除当前 Windows 用户保存的水鱼令牌？\n已保存的 cache 不受影响。",Program.Title,
                MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) { Send("cancel");return; }
            binding.Remove();
            SendBinding();
            Send("removed:已解绑，本机凭据已删除。");
            return;
        }
        if(command=="fish" || command=="rebind") {
            try {
                byte[] records=await binding.Fetch(command=="rebind",AskKey,FishApi.Read);
                if(records==null) { Send("cancel");return; }
                SendBinding();
                Send("fish:"+Convert.ToBase64String(records));
            } catch(InvalidDataException invalid) { Send("error:"+invalid.Message); }
              catch(IOException error) { Send("error:"+error.Message); }
              catch { Send("error:无法从水鱼读取成绩，请检查网络或选择本地 JSON、CSV 文件。"); }
            return;
        }
        string[] parts=command.Split(new[]{':'},3);
        if(parts.Length!=3 || (parts[0]!="copy" && parts[0]!="write" && parts[0]!="editcopy")) return;
        var picked=parts[0]=="editcopy"?editing:current;
        if(picked==null || picked.Session!=parts[1]) throw new IOException("请重新选择原始 cache。");
        byte[] data=Convert.FromBase64String(parts[2]);
        if(parts[0]!="write") {
            using(var save=new SaveFileDialog {Title="另存新 cache，建议选择空文件夹",FileName="cache",AddExtension=false,
                Filter="所有文件 (*.*)|*.*",RestoreDirectory=true,OverwritePrompt=false}) {
                if(save.ShowDialog(this)!=DialogResult.OK) {Send("cancel");return;}
                picked.CopyTo(save.FileName,data);
                Send("saved:已另存并校验副本  "+save.FileName);
            }
        } else {
            if(!picked.CanReplace) throw new IOException("此文件仅支持另存副本。");
            if(MessageBox.Show(this,"请先完全退出 AstroDX。\n\n将备份原存档并更新以下文件\n"+picked.Name+
                "\n\n备份位于同目录的 ScoreBackups 文件夹。确认写入吗？",Program.Title,
                MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) {Send("cancel");return;}
            string backup=picked.Replace(data);
            current=null;
            Send("written:写入成功，原存档备份在  "+backup);
        }
    }
    string AskKey() {
        using(var dlg=new Form {Text="绑定水鱼 Import-Token",Font=new Font("Microsoft YaHei UI",10),BackColor=Color.White,
            FormBorderStyle=FormBorderStyle.FixedDialog,StartPosition=FormStartPosition.CenterParent,
            ShowInTaskbar=false,MinimizeBox=false,MaximizeBox=false,AutoScaleMode=AutoScaleMode.Dpi,
            AutoScaleDimensions=new SizeF(96,96),ClientSize=new Size(490,230)}) {
            var help=new Label {Text="请填水鱼「编辑个人资料」中的 Import-Token。\n程序仅读取水鱼成绩。验证后将令牌保存在 Windows 凭据管理器，下次自动使用，可随时解绑。",Location=new Point(22,19),Size=new Size(449,78)};
            var box=new TextBox {UseSystemPasswordChar=true,Location=new Point(23,103),Width=444,MaxLength=1024,TabIndex=0};
            var ok=new Button {Location=new Point(345,164),Size=new Size(122,40),Text="绑定并导入",Enabled=false,DialogResult=DialogResult.OK};
            var cancel=new Button {Location=new Point(229,164),Size=new Size(105,40),Text="取消",DialogResult=DialogResult.Cancel};
            box.TextChanged+=(s,e)=>ok.Enabled=box.Text.Length>0 && box.Text.All(ch=>ch>32 && ch<127);
            dlg.Controls.AddRange(new Control[]{help,box,ok,cancel});
            dlg.AcceptButton=ok;dlg.CancelButton=cancel;
            if(dlg.ShowDialog(this)!=DialogResult.OK) return null;
            string key=box.Text;
            box.Clear();
            return key;
        }
    }
}
