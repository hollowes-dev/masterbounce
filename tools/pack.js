const {packager}=require('/home/claude/masterbounce/node_modules/@electron/packager');
packager({dir:'/tmp/b/src',out:'/tmp/b/out',name:'Master Bounce',platform:'darwin',arch:'x64',electronVersion:'37.2.0',appBundleId:'br.masterlive.bounce',appVersion:'2.1.1',buildVersion:'2.1.1',icon:'/tmp/b/icon.icns',asar:false,overwrite:true,prune:false,appCategoryType:'public.app-category.music',
 extendInfo:{NSAppleEventsUsageDescription:'O Master Bounce usa os menus do Logic Pro para exportar as pistas.'}}).then(console.log,e=>{console.error(e);process.exit(1)});
