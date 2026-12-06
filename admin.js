const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
const rand = n => "R" + Number(n).toLocaleString("en-ZA");

function el(tag, text, attrs) {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null) e.textContent = text;
  if (attrs) Object.assign(e, attrs);
  return e;
}
function say(text) { $("msg").textContent = text; }

async function login() {
  $("login-error").textContent = "";
  const { error } = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  if (error) { $("login-error").textContent = "Login failed."; return; }
  start();
}

async function logout() {
  await db.auth.signOut();
  location.reload();
}

async function start() {
  const { data: session } = await db.auth.getSession();
  if (!session.session) return;
  const { data: ok } = await db.rpc("is_admin");
  if (!ok) {
    await db.auth.signOut();
    $("login-error").textContent = "This account is not an administrator.";
    return;
  }
  $("login").style.display = "none";
  $("dash").style.display = "block";
  $("logout").style.display = "inline-block";
  loadOrders();
  loadProducts();
}

function tab(name) {
  $("orders-tab").style.display = name === "orders" ? "block" : "none";
  $("products-tab").style.display = name === "products" ? "block" : "none";
}

/* ---------- Orders ---------- */
async function loadOrders() {
  const { data, error } = await db.from("orders").select("*").order("created_at", { ascending: false });
  const t = $("orders-table");
  t.innerHTML = "";
  if (error) { say("Could not load orders."); return; }

  const head = el("tr");
  ["Ref", "Date", "Customer", "Phone", "Items", "Total", "Proof", "Status"].forEach(h => head.appendChild(el("th", h)));
  t.appendChild(head);

  data.forEach(o => {
    const tr = el("tr");
    tr.appendChild(el("td", o.reference));
    tr.appendChild(el("td", new Date(o.created_at).toLocaleString("en-ZA")));
    tr.appendChild(el("td", o.customer_name));
    const ph = el("td");
    ph.appendChild(el("a", o.phone, { href: "https://wa.me/" + o.phone.replace(/\D/g, "").replace(/^0/, "27"), target: "_blank", rel: "noopener" }));
    tr.appendChild(ph);
    tr.appendChild(el("td", o.items.map(i => `${i.qty}x ${i.name} ${i.storage}`).join(", ")));
    tr.appendChild(el("td", rand(o.total)));

    const pr = el("td");
    if (o.proof_path) {
      pr.appendChild(el("button", "View", { onclick: () => viewProof(o.proof_path) }));
    } else pr.textContent = "None yet";
    tr.appendChild(pr);

    const st = el("td");
    const sel = el("select");
    ["Pending", "Verified", "Rejected"].forEach(s => {
      const opt = el("option", s, { value: s });
      if (s === o.status) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.onchange = async () => {
      if (sel.value === "Rejected" && !confirm("Reject this order? Stock will be returned.")) { sel.value = o.status; return; }
      const { error } = await db.from("orders").update({ status: sel.value }).eq("id", o.id);
      say(error ? "Could not update status." : `Order ${o.reference} marked ${sel.value}.`);
      loadOrders(); loadProducts();
    };
    st.appendChild(sel);
    tr.appendChild(st);
    t.appendChild(tr);
  });
  if (data.length === 0) say("No orders yet.");
}

async function viewProof(path) {
  const w = window.open("", "_blank");
  const { data, error } = await db.storage.from("proofs").createSignedUrl(path, 120);
  if (error) { if (w) w.close(); say("Could not open proof."); return; }
  if (w) w.location = data.signedUrl; else say("Allow pop-ups to view the proof.");
}

/* ---------- Products ---------- */
async function loadProducts() {
  const { data, error } = await db.from("products").select("*").order("sort").order("id");
  const t = $("products-table");
  t.innerHTML = "";
  if (error) { say("Could not load products."); return; }

  const head = el("tr");
  ["Phone", "Storage", "Price (R)", "Stock", ""].forEach(h => head.appendChild(el("th", h)));
  t.appendChild(head);

  data.forEach(p => {
    const tr = el("tr");
    tr.appendChild(el("td", p.name));
    tr.appendChild(el("td", p.storage));
    const price = el("input", null, { type: "number", min: "1", value: p.price ?? "" });
    const stock = el("input", null, { type: "number", min: "0", value: p.stock });
    const c1 = el("td"); c1.appendChild(price);
    const c2 = el("td"); c2.appendChild(stock);
    tr.append(c1, c2);

    const c3 = el("td");
    c3.appendChild(el("button", "Save", { onclick: async () => {
      const pv = price.value === "" ? null : Number(price.value);
      const sv = Number(stock.value);
      if ((pv !== null && !(pv > 0)) || !Number.isInteger(sv) || sv < 0) { say("Enter a valid price and stock."); return; }
      const { error } = await db.from("products").update({ price: pv, stock: sv }).eq("id", p.id);
      say(error ? "Could not save." : `${p.name} ${p.storage} saved.`);
    }}));
    c3.appendChild(el("button", "Delete", { onclick: async () => {
      if (!confirm(`Delete ${p.name} ${p.storage}?`)) return;
      const { error } = await db.from("products").delete().eq("id", p.id);
      say(error ? "Could not delete." : "Deleted.");
      loadProducts();
    }}));
    tr.appendChild(c3);
    t.appendChild(tr);
  });
}

async function addProduct() {
  const name = $("new-name").value.trim();
  const storage = $("new-storage").value.trim();
  if (!name || !storage) { say("Enter a name and storage size."); return; }
  const { error } = await db.from("products").insert({ name, storage, sort: 99 });
  say(error ? "Could not add phone." : "Phone added. Set its price and stock above.");
  $("new-name").value = ""; $("new-storage").value = "";
  loadProducts();
}

start();
