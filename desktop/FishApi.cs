using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;

// No cache paths, records, scores, endpoint or HTTP method arguments enter this client.
internal static class FishApi {
    internal static Task<byte[]> Read(string token) {
        if ((int)ServicePointManager.SecurityProtocol!=0) ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        return ReadOnce(token,new HttpClientHandler {AllowAutoRedirect=false,UseCookies=false,
            AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate});
    }
    internal static async Task<byte[]> ReadOnce(string token,HttpMessageHandler handler) {
        using(var client=new HttpClient(handler) {Timeout=TimeSpan.FromSeconds(28),MaxResponseContentBufferSize=12582912})
        using(var req=new HttpRequestMessage(HttpMethod.Get,"https://www.diving-fish.com/api/maimaidxprober/player/records")) {
            req.Headers.Add("Import-Token",token);
            req.Headers.Add("Accept","application/json");
            using(var res=await client.SendAsync(req)) {
                int status=(int)res.StatusCode;
                if(status==400 || status==401 || status==403) throw new InvalidDataException("水鱼授权失败，请核对 Import-Token。若令牌已过期，请点击「重新绑定」。");
                if(status!=200) throw new InvalidDataException("水鱼读取失败（HTTP "+status+"），请稍后重试。");
                return await res.Content.ReadAsByteArrayAsync();
            }
        }
    }
}
