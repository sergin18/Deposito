const express=require('express'),multer=require('multer'),bcrypt=require('bcryptjs'),crypto=require('crypto'),path=require('path'),fs=require('fs');
const {DatabaseSync}=require('node:sqlite');
const DATA=process.env.DATA_DIR||path.join(__dirname,'data'),UP=path.join(DATA,'uploads');
fs.mkdirSync(UP,{recursive:true});
const db=new DatabaseSync(path.join(DATA,'loja.db'));
db.exec(`CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,description TEXT DEFAULT '',price REAL NOT NULL DEFAULT 0,unit TEXT DEFAULT 'unidade',category TEXT DEFAULT 'Outros materiais',stock INTEGER DEFAULT 0,active INTEGER DEFAULT 1,image TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT UNIQUE NOT NULL,hash TEXT NOT NULL,role TEXT DEFAULT 'staff');
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires INTEGER);`);
if(!db.prepare('SELECT 1 FROM users').get()){
  const u=process.env.ADMIN_USER||'admin',p=process.env.ADMIN_PASS;
  if(!p){console.error('Defina ADMIN_PASS (senha do administrador) antes de iniciar.');process.exit(1)}
  db.prepare('INSERT INTO users(username,hash,role) VALUES(?,?,?)').run(u,bcrypt.hashSync(p,10),'admin');
  console.log('Administrador criado:',u);
}
const app=express();app.set('trust proxy',1);app.use(express.json({limit:'1mb'}));
const upload=multer({storage:multer.diskStorage({destination:UP,filename:(r,f,cb)=>cb(null,crypto.randomBytes(12).toString('hex')+({'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}[f.mimetype]||'.bin'))}),limits:{fileSize:5e6},fileFilter:(r,f,cb)=>cb(null,['image/jpeg','image/png','image/webp'].includes(f.mimetype))});
const cookie=r=>(r.headers.cookie||'').split(';').map(s=>s.trim().split('=')).find(x=>x[0]==='sid')?.[1];
function auth(req,res,next){const t=cookie(req);const s=t&&db.prepare('SELECT u.id,u.username,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?').get(t,Date.now());if(!s)return res.status(401).json({error:'Não autorizado'});req.user=s;next()}
const adminOnly=(req,res,next)=>req.user.role==='admin'?next():res.status(403).json({error:'Somente o administrador'});
const tries={};
app.post('/api/login',(req,res)=>{const k=req.ip,t=tries[k]||{n:0,at:Date.now()};if(Date.now()-t.at>9e5){t.n=0;t.at=Date.now()}if(t.n>=8)return res.status(429).json({error:'Muitas tentativas. Aguarde 15 minutos.'});
  const u=db.prepare('SELECT * FROM users WHERE username=?').get(String(req.body.username||''));
  if(!u||!bcrypt.compareSync(String(req.body.password||''),u.hash)){t.n++;tries[k]=t;return res.status(401).json({error:'Usuário ou senha incorretos'})}
  const tok=crypto.randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(tok,u.id,Date.now()+7*864e5);
  res.setHeader('Set-Cookie',`sid=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${req.secure?'; Secure':''}`);res.json({ok:true,role:u.role})});
app.post('/api/logout',(req,res)=>{const t=cookie(req);if(t)db.prepare('DELETE FROM sessions WHERE token=?').run(t);res.setHeader('Set-Cookie','sid=; Path=/; Max-Age=0');res.json({ok:true})});
app.get('/api/me',auth,(req,res)=>res.json(req.user));
const pub=r=>({id:r.id,name:r.name,description:r.description,price:r.price,unit:r.unit,category:r.category,stock:r.stock,active:!!r.active,image:r.image});
app.get('/api/products',(req,res)=>res.json(db.prepare('SELECT * FROM products WHERE active=1 ORDER BY name').all().map(pub)));
app.get('/api/admin/products',auth,(req,res)=>res.json(db.prepare('SELECT * FROM products ORDER BY name').all().map(pub)));
function fields(b){return [String(b.name||'').trim().slice(0,150),String(b.description||'').slice(0,600),Math.max(0,+b.price||0),String(b.unit||'unidade').slice(0,20),String(b.category||'Outros materiais').slice(0,40),Math.max(0,parseInt(b.stock)||0),b.active===false||b.active==='0'||b.active==='false'?0:1]}
app.post('/api/admin/products',auth,upload.single('image'),(req,res)=>{const f=fields(req.body);if(!f[0])return res.status(400).json({error:'Nome obrigatório'});
  const r=db.prepare('INSERT INTO products(name,description,price,unit,category,stock,active,image) VALUES(?,?,?,?,?,?,?,?)').run(...f,req.file?'/uploads/'+req.file.filename:'');res.json({id:Number(r.lastInsertRowid)})});
app.put('/api/admin/products/:id',auth,upload.single('image'),(req,res)=>{const old=db.prepare('SELECT * FROM products WHERE id=?').get(req.params.id);if(!old)return res.sendStatus(404);const f=fields({...old,...req.body});
  let img=old.image;if(req.file){img='/uploads/'+req.file.filename;rm(old.image)}
  db.prepare('UPDATE products SET name=?,description=?,price=?,unit=?,category=?,stock=?,active=?,image=? WHERE id=?').run(...f,img,req.params.id);res.json({ok:true})});
app.delete('/api/admin/products/:id',auth,(req,res)=>{const o=db.prepare('SELECT image FROM products WHERE id=?').get(req.params.id);if(o)rm(o.image);db.prepare('DELETE FROM products WHERE id=?').run(req.params.id);res.json({ok:true})});
function rm(i){if(i&&i.startsWith('/uploads/'))fs.rm(path.join(UP,path.basename(i)),()=>{})}
app.get('/api/admin/users',auth,adminOnly,(req,res)=>res.json(db.prepare('SELECT id,username,role FROM users').all()));
app.post('/api/admin/users',auth,adminOnly,(req,res)=>{const u=String(req.body.username||'').trim(),p=String(req.body.password||'');if(!u||p.length<6)return res.status(400).json({error:'Usuário e senha (mín. 6 caracteres)'});
  try{db.prepare('INSERT INTO users(username,hash,role) VALUES(?,?,?)').run(u,bcrypt.hashSync(p,10),'staff');res.json({ok:true})}catch{res.status(400).json({error:'Usuário já existe'})}});
app.delete('/api/admin/users/:id',auth,adminOnly,(req,res)=>{if(+req.params.id===req.user.id)return res.status(400).json({error:'Não é possível excluir a si mesmo'});db.prepare('DELETE FROM users WHERE id=?').run(req.params.id);res.json({ok:true})});
app.post('/api/admin/password',auth,(req,res)=>{const p=String(req.body.password||'');if(p.length<6)return res.status(400).json({error:'Mínimo 6 caracteres'});db.prepare('UPDATE users SET hash=? WHERE id=?').run(bcrypt.hashSync(p,10),req.user.id);res.json({ok:true})});
app.use('/uploads',express.static(UP,{maxAge:'7d'}));app.use(express.static(path.join(__dirname,'public')));
app.use((e,req,res,next)=>res.status(400).json({error:e.message}));
app.listen(process.env.PORT||3000,()=>console.log('Loja no ar'));
