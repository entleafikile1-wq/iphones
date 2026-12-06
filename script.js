const WHATSAPP = "27735416297";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let products = [];
let cart = []; // [{ id, qty }]
let order = null; // { reference, total }

const $ = id => document.getElementById(id);
const rand = n => "R" + Number(n).toLocaleString("en-ZA");
const hasPrice = p => Number.isFinite(Number(p.price)) && Number(p.price) > 0;

async function loadProducts() {
  const { data, error } = await db
    .from("products")
    .select("id,name,storage,price,stock")
    .order("sort")
    .order("id");
  if (error) {
    $("products").textContent = "Could not load products. Please try again later.";
    return;
  }
  products = data;
  displayProducts();
}

function displayProducts() {
  const box = $("products");
  box.innerHTML = "";
  products.forEach(p => {
    const card = document.createElement("div");
    card.className = "product";

    const name = document.createElement("h3");
    name.textContent = p.name;
    const storage = document.createElement("p");
    storage.textContent = p.storage;
    const price = document.createElement("p");
    price.className = "price";
    price.textContent = hasPrice(p) ? rand(p.price) : "Price not set";

    const btn = document.createElement("button");
    if (!hasPrice(p)) { btn.textContent = "UNAVAILABLE"; btn.disabled = true; }
    else if (p.stock < 1) { btn.textContent = "OUT OF STOCK"; btn.disabled = true; }
    else { btn.textContent = "ADD TO BAG"; btn.onclick = () => addToCart(p.id); }

    card.append(name, storage, price, btn);
    box.appendChild(card);
  });
}

function addToCart(id) {
  const p = products.find(x => x.id === id);
  const line = cart.find(c => c.id === id);
  const qty = line ? line.qty : 0;
  if (qty >= p.stock) { alert("No more stock available for this phone."); return; }
  if (line) line.qty++; else cart.push({ id, qty: 1 });
  updateCart();
}

function changeQty(id, delta) {
  const line = cart.find(c => c.id === id);
  const p = products.find(x => x.id === id);
  line.qty += delta;
  if (line.qty > p.stock) line.qty = p.stock;
  if (line.qty < 1) cart = cart.filter(c => c.id !== id);
  updateCart();
}

function cartTotal() {
  return cart.reduce((s, c) => s + Number(products.find(p => p.id === c.id).price) * c.qty, 0);
}

function updateCart() {
  $("count").textContent = cart.reduce((s, c) => s + c.qty, 0);
  const box = $("cart-items");
  box.innerHTML = "";
  if (cart.length === 0) box.textContent = "Your bag is empty.";

  cart.forEach(c => {
    const p = products.find(x => x.id === c.id);
    const row = document.createElement("p");
    row.textContent = `${p.name} (${p.storage}) x ${c.qty} - ${rand(p.price * c.qty)} `;
    const minus = document.createElement("button");
    minus.textContent = "-";
    minus.onclick = () => changeQty(c.id, -1);
    const plus = document.createElement("button");
    plus.textContent = "+";
    plus.onclick = () => changeQty(c.id, 1);
    row.append(minus, " ", plus);
    box.appendChild(row);
  });
  $("total").textContent = "Total: " + rand(cartTotal());
}

function showCart() {
  $("cart").scrollIntoView({ behavior: "smooth" });
}

async function placeOrder() {
  const err = $("order-error");
  err.textContent = "";
  if (cart.length === 0) { err.textContent = "Your bag is empty."; return; }
  const name = $("cust-name").value.trim();
  const phone = $("cust-phone").value.trim();
  if (name.length < 2) { err.textContent = "Please enter your name."; return; }
  if (phone.replace(/\D/g, "").length < 9) { err.textContent = "Please enter a valid phone number."; return; }

  $("order-btn").disabled = true;
  const { data, error } = await db.rpc("place_order", {
    p_name: name,
    p_phone: phone,
    p_items: cart.map(c => ({ id: c.id, qty: c.qty }))
  });
  $("order-btn").disabled = false;

  if (error) {
    err.textContent = error.message;
    loadProducts(); // stock or prices may have changed
    return;
  }

  order = data;
  $("pay-ref").textContent = order.reference;
  $("pay-ref2").textContent = order.reference;
  $("pay-total").textContent = rand(order.total);
  $("details").style.display = "none";
  $("payment").style.display = "block";
  $("payment").scrollIntoView({ behavior: "smooth" });
}

async function uploadProof() {
  const err = $("proof-error");
  err.textContent = "";
  const file = $("proof-file").files[0];
  if (!file) { err.textContent = "Please choose your proof of payment."; return; }
  if (file.size > 5 * 1024 * 1024) { err.textContent = "File is too large (max 5 MB)."; return; }
  const exts = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
  const ext = exts[file.type];
  if (!ext) { err.textContent = "Only JPG, PNG or PDF files are allowed."; return; }

  $("proof-btn").disabled = true;
  const path = `${order.reference}/proof-${Date.now()}.${ext}`;
  const up = await db.storage.from("proofs").upload(path, file, { contentType: file.type });
  if (up.error) {
    err.textContent = "Upload failed. Please try again, or send the proof on WhatsApp.";
    $("proof-btn").disabled = false;
    return;
  }
  const link = await db.rpc("attach_proof", { p_ref: order.reference, p_path: path });
  if (link.error || link.data !== true) {
    err.textContent = "Could not link your upload. Please send the proof on WhatsApp.";
    $("proof-btn").disabled = false;
    return;
  }

  $("done-ref").textContent = order.reference;
  const msg = `Hello Siyanda iPhones. I placed order ${order.reference} (${rand(order.total)}) and uploaded my proof of payment.`;
  $("done-wa").href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`;
  $("payment").style.display = "none";
  $("done").style.display = "block";
  $("done").scrollIntoView({ behavior: "smooth" });
  cart = [];
  updateCart();
  loadProducts();
}

loadProducts();
