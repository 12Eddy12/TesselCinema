// Inserted into the TV service. Allow only local MiniDLNA media paths.
function cinemaMedia(req,res,q){
    var url = require('url').parse(String(q.src || ''));
    function fail(){
        if (!res.headersSent) cors(res,502,'text/plain');
        res.end();
    }
    if (url.protocol !== 'http:' || url.auth || !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)[\d.]+$/.test(url.hostname)
        || !require('net').isIPv4(url.hostname)
        || !/^\/(?:MediaItems\/\d+\.(?:jpg|jpeg|png|mp4|mov|m4v)|Resized\/\d+\.jpg\?width=\d+,height=\d+)$/i.test(url.path)) return fail();
    var headers = {};
    if (/^bytes=\d+-\d+$/.test(req.headers.range)) headers.Range=req.headers.range;
    var upstream=http.get({hostname:url.hostname,port:url.port||8200,path:url.path,headers:headers,agent:false},function(reply){
        if (reply.statusCode !== (headers.Range ? 206 : 200)) {
            reply.destroy(); return fail();
        }
        var extra={};
        if(reply.headers['content-range']) extra['Content-Range']=reply.headers['content-range'];
        if(reply.headers['content-length']) extra['Content-Length']=reply.headers['content-length'];
        cors(res,reply.statusCode,reply.headers['content-type']||'application/octet-stream',extra);
        reply.on('error',fail);
        reply.pipe(res);
    });
    res.on('close',function(){upstream.abort()});
    upstream.setTimeout(15000,function(){upstream.abort();fail()});
    upstream.on('error',fail);
}
