#if BINDING_TEST
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Http;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
internal class TestBinding {
    static void Assert(bool condition) { if(!condition)throw new Exception("Binding test failure"); }
    static string NeverAsk() {throw new Exception("Unexpected request to type token");}
    sealed class Inspect : HttpMessageHandler {
        public int calls;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken ct) {
            calls++;
            Assert(r.Method==HttpMethod.Get && r.Content==null && r.RequestUri.AbsoluteUri=="https://www.diving-fish.com/api/maimaidxprober/player/records");
            Assert(r.Headers.All(h=>h.Key=="Import-Token"||h.Key=="Accept"));
            var token=r.Headers.GetValues("Import-Token").Single();
            Assert(token=="example-only-A" || token=="example-only-B");
            string response="{\"nickname\":\"secret-name\",\"import_token\":\"masked\",\"records\":[{\"title\":\"Altale\",\"achievements\":101.0,\"fc\":\"app\",\"type\":\"SD\",\"song_id\":837,\"level_index\":1,\"dxScore\":744}]}";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(response,Encoding.UTF8,"application/json")});
        }
    }
    static async Task<byte[]> MockGet(string token) {
        var inspector=new Inspect();
        var data=await FishApi.ReadOnce(token,inspector);
        Assert(inspector.calls==1);
        return data;
    }
    static int Main(string[] args) {
        string id=args.Length==0?Guid.NewGuid().ToString("N"):Guid.ParseExact(args[0],"N").ToString("N");
        var store=new FishBinding(id);
        if(args.Length!=0) {
            Assert(store.Read()=="example-only-A");
            Assert(store.Fetch(false,NeverAsk,MockGet).GetAwaiter().GetResult()!=null);
            Console.WriteLine("PASS separate process loaded saved test credential and skipped prompt");
            return 0;
        }
        Assert(store.Read()==null);
        try {
            Func<string,Task<byte[]>> bad=k=>Task.FromResult(Encoding.UTF8.GetBytes("{\"status\":\"error\"}"));
            try {store.Fetch(false,()=>"invalid",bad).GetAwaiter().GetResult();throw new Exception("Unexpected success");}
            catch(InvalidDataException){}
            Assert(store.Read()==null);
            var clean=Encoding.UTF8.GetString(store.Fetch(false,()=>"example-only-A",MockGet).GetAwaiter().GetResult());
            Assert(clean.Contains("Altale") && !clean.Contains("secret-name") && !clean.Contains("masked"));
            Console.WriteLine("PASS validation before save, returned records only");
            var start=new ProcessStartInfo(typeof(TestBinding).Assembly.Location,id) {CreateNoWindow=true,UseShellExecute=false,WindowStyle=ProcessWindowStyle.Hidden};
            using(var child=Process.Start(start)) {Assert(child.WaitForExit(8000)&&child.ExitCode==0);}
            Console.WriteLine("PASS new process skipped prompt, only one GET with no query string or body");
            Assert(store.Fetch(true,()=>null,MockGet).GetAwaiter().GetResult()==null);
            try {store.Fetch(true,()=>"invalid",bad).GetAwaiter().GetResult();throw new Exception("Replaced on error");}
            catch(InvalidDataException){}
            Assert(store.Read()=="example-only-A");
            store.Fetch(true,()=>"example-only-B",MockGet).GetAwaiter().GetResult();
            Assert(store.Read()=="example-only-B");
            Console.WriteLine("PASS cancelled and failed rebind kept existing value; valid rebind updated it");
        } finally {store.Remove();}
        Assert(store.Read()==null);
        Console.WriteLine("PASS removed isolated test binding");
        return 0;
    }
}
#endif
