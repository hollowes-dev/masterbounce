// Servidor PTSL simulado. mode: 'new' aceita nomes atuais; 'old' so aceita files_list (Pro Tools 2023.12)
const path=require('path'),grpc=require('@grpc/grpc-js'),pl=require('@grpc/proto-loader');const {wav}=require('./fake');
exports.start=(mode,port)=>new Promise(res=>{
  const P=grpc.loadPackageDefinition(pl.loadSync(path.join(__dirname,'../ptsl.proto'),{keepCase:true,defaults:true})).ptsl.PTSL,log=[],solo=new Set(['Guitarra']),st={sel:null,fail:null,open:true,opened:[]};
  const T=[['Click','TT_Audio'],['Guitarra','TT_Audio'],['Baixo','TT_Audio',true],['Piano','TT_Instrument'],['Reverb','TT_Aux'],['Master 1','TT_Master'],['MIDI 1','TT_Midi'],['Velha','TT_Audio',false,true]];
  const s=new grpc.Server();
  s.addService(P.service,{SendGrpcRequest(c,cb){
    const h=c.request.header,b=c.request.request_body_json?JSON.parse(c.request.request_body_json):{};log.push([h.command,b]);
    const ok=o=>cb(null,{header:{status:3},response_body_json:o?JSON.stringify(o):''}),no=m=>cb(null,{header:{status:4},response_error_json:JSON.stringify({errors:[{command_error_message:m}]})});
    if(h.command>13&&h.command!==55&&h.command!==70&&h.session_id!=='sid')return no('sem registro');
    switch(h.command){
      case 13:case 81:if(h.command===81)st.sel=b;return ok();case 55:return ok({version:mode==='new'?2025:2});case 70:return ok({session_id:'sid'});case 1:st.open=true;st.opened.push(b.session_path);return ok();case 17:st.open=false;st.close=b;return ok();case 42:return st.open?ok({session_name:'Louvor'}):no('no session');case 35:return ok({sample_rate:'SR_48000'});
      case 3:return ok({track_list:T.map(([name,type,m,ia],i)=>({name,type,index:i,track_attributes:{is_inactive:ia?'SetExplicitly':'None',is_muted:!!m,is_soloed:solo.has(name)}}))});
      case 128:return mode==='new'?ok({source_list:['Out 1-2','Out 3-4']}):no('unsupported');
      case 69:return ok({memory_locations:[{name:'Verso',start_time:'0:10.435',time_properties:'TP_Marker'},{name:'Intro',start_time:'0:00.000',time_properties:'TP_Marker'},{name:'Zoom',start_time:'',time_properties:'TP_None'}]});
      case 118:return no('unsupported');case 82:return ok({in_time:'0',out_time:'0'});
      case 86:for(const n of b.track_names)b.enabled?solo.add(n):solo.delete(n);return ok();
      case 28:{if(mode==='old'&&(b.mix_source_list||b.file_type!=='EM_WAV'))return no('Invalid parameter');st.solos=(st.solos||[]).concat([[...solo]]);if(!solo.size||/^MB\d+$/.test(b.file_name)&&solo.size!==1)return no('solo errado '+[...solo]);const n=[...solo][0];if(n===st.fail)return no('Disk full');
        wav(path.join(b.location_info.directory,b.file_name+'.wav'),{sec:4,rate:+b.audio_info.sample_rate.slice(3),f:100+50*T.findIndex(t=>t[0]===n)});return ok({})}
      default:return no('?')}
  },SendGrpcStreamingRequest(){}});
  s.bindAsync('127.0.0.1:'+port,grpc.ServerCredentials.createInsecure(),()=>res({log,solo,st,stop:()=>s.forceShutdown()}));
});
