// Import only static geometry. Never load external buffers, materials or scripts.
export function importModel(name,buffer,tint=0x52e3ce) {
  const vertices=[], faces=[];
  const fail=message=>{throw Error(message)};
  const check=ok=>{if(!ok)fail('Invalid mesh. Export a static OBJ or uncompressed GLB with triangle faces.')};
  const integer=n=>Number.isSafeInteger(n)&&n>=0;
  const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
  if(buffer.byteLength>2097152) fail('Choose a model under 2 MB.');
  function budget(n,f) {
    if(vertices.length+n>1536 || faces.length+f>1024) fail('Simplify this model to 1,536 vertices and 1,024 triangles or fewer.');
  }
  function triangle(a,b,c,color=tint) {
    budget(0,1);
    check([a,b,c].every(i=>integer(i)&&i<vertices.length));
    if(a!==b && a!==c && b!==c) faces.push([color,a,b,c]);
  }
  if(/\.obj$/i.test(name)) {
    for(const line of new TextDecoder().decode(buffer).split(/\r?\n/)) {
      const [op,...args]=line.split('#')[0].trim().split(/\s+/);
      if(op==='v') {
        budget(1,0);
        const v=args.slice(0,3).map(Number);
        check(vec(v,3)); vertices.push(v);
      } else if(op==='f') {
        check(args.length>=3);
        budget(0,args.length-2);
        const ids=args.map(token=>{
          const n=Number(token.split('/')[0]);
          return n<0?vertices.length+n:n-1;
        });
        for(let i=2;i<ids.length;i++) triangle(ids[0],ids[i-1],ids[i]);
      }
    }
  } else if(/\.glb$/i.test(name)) {
    const dv=new DataView(buffer),uint=i=>dv.getUint32(i,true);
    check(buffer.byteLength>=28&&uint(0)===0x46546c67&&uint(4)===2&&uint(8)===buffer.byteLength&&uint(16)===0x4e4f534a);
    const end=20+uint(12), base=end+8;
    check(base<=buffer.byteLength && uint(end+4)===0x004e4942 && base+uint(end)<=buffer.byteLength);
    const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,end-20)));
    check(doc.asset?.version==='2.0'&&doc.buffers?.length===1&&!doc.buffers[0].uri);
    if(doc.extensionsRequired?.length) fail('Export a GLB without compression or required extensions.');
    function accessor(index,pos) {
      const a=doc.accessors?.[index],v=doc.bufferViews?.[a?.bufferView];
      check(integer(index)&&a&&v&&v.buffer===0&&!a.sparse&&integer(a.count)&&a.count>0);
      check(pos?a.type==='VEC3'&&a.componentType===5126:a.type==='SCALAR'&&[5121,5123,5125].includes(a.componentType));
      const size=pos?12:a.componentType===5121?1:a.componentType===5123?2:4;
      const offset=a.byteOffset??0, start=v.byteOffset??0, step=v.byteStride??size;
      check([step,start,offset,v.byteLength].every(integer)&&step>=size&&start+v.byteLength<=uint(end)&&offset+(a.count-1)*step+size<=v.byteLength);
      return {count:a.count,get(i){
        const k=base+start+offset+i*step;
        return pos?[0,4,8].map(j=>dv.getFloat32(k+j,true)):size===1?dv.getUint8(k):size===2?dv.getUint16(k,true):uint(k);
      }};
    }
    function transform(node) {
      if(node.matrix) {
        const m=node.matrix; check(vec(m,16));
        return ([x,y,z])=>[0,1,2].map(i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]);
      }
      const s=node.scale??[1,1,1],t=node.translation??[0,0,0],q=node.rotation??[0,0,0,1];
      check(vec(s,3)&&vec(t,3)&&vec(q,4));
      const [a,b,c,w]=q;
      return v=>{
        const [x,y,z]=v.map((u,i)=>u*s[i]),u=2*(b*z-c*y),r=2*(c*x-a*z),h=2*(a*y-b*x);
        return [x+w*u+b*h-c*r+t[0],y+w*r+c*u-a*h+t[1],z+w*h+a*r-b*u+t[2]];
      };
    }
    function mesh(index,apply) {
      const m=doc.meshes?.[index];
      check(integer(index)&&Array.isArray(m?.primitives));
      for(const prim of m.primitives) {
        check((prim.mode??4)===4);
        const pos=accessor(prim.attributes?.POSITION,true);
        const ids=prim.indices==null?{count:pos.count,get:i=>i}:accessor(prim.indices,false);
        check(ids.count%3===0);budget(pos.count,ids.count/3);
        const rgb=doc.materials?.[prim.material]?.pbrMetallicRoughness?.baseColorFactor;
        const color=vec(rgb,4)?rgb.slice(0,3).reduce((c,v)=>c*256+Math.round(255*Math.min(1,Math.max(0,v))**(1/2.2)),0):tint;
        const offset=vertices.length;
        for(let i=0;i<pos.count;i++) vertices.push(apply(pos.get(i)));
        for(let i=0;i<ids.count;i+=3) triangle(offset+ids.get(i),offset+ids.get(i+1),offset+ids.get(i+2),color);
      }
    }
    const seen=new Set();
    function visit(index,parent,level) {
      const node=doc.nodes?.[index];
      check(integer(index)&&node&&level<40&&!seen.has(index)&&seen.size<256);
      seen.add(index);
      const local=transform(node), apply=v=>parent(local(v));
      if(node.mesh!=null) mesh(node.mesh,apply);
      for(const child of node.children??[]) visit(child,apply,level+1);
    }
    const roots=doc.scenes?.[doc.scene??0]?.nodes;
    if(roots) for(const index of roots) visit(index,v=>v,0);
    else for(let i=0;i<doc.meshes?.length;i++) mesh(i,v=>v);
  } else fail('Choose an OBJ or GLB file.');
  check(faces.length&&vertices.every(v=>vec(v,3)));
  const center=[0,1,2].map(i=>{
    const axis=vertices.map(v=>v[i]); return (Math.min(...axis)+Math.max(...axis))/2;
  });
  const points=vertices.map(v=>v.map((n,i)=>(n-center[i])*(i===0?1:-1)));
  const scale=Math.max(...points.map(v=>Math.hypot(...v)));
  check(Number.isFinite(scale)&&scale>0);
  const normalized=points.map(v=>v.map(n=>Math.round(n/scale*2047)/2047 || 0));
  const clean=faces.filter(([,a,b,c])=>{
    const [u,v]=[b,c].map(j=>normalized[j].map((n,i)=>n-normalized[a][i]));
    return u.some((n,i)=>n*v[(i+1)%3]!==v[i]*u[(i+1)%3]);
  });
  check(clean.length);
  const title=Array.from(name.replace(/\.[^.]*$/,'').replace(/[\x00-\x1f]/g,'').trim()).slice(0,16).join('');
  return {name:title||'Model',vertices:normalized,faces:clean};
}
