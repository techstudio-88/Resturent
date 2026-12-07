"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, LoaderCircle, Minus, Plus, Search, ShoppingBag, Trash2, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
import "./pos.css";

type Membership = { restaurant_id: string; name: string; role: string };
type Branch = { id: string; name: string };
type Table = { id: string; code: string; label: string; branch_id: string };
type Category = { id: string; name: string; sort: number };
type MenuItem = { id: string; category_id: string; name: string; description: string; base_price_paise: number; image_url: string | null; available: boolean };
type Variant = { id: string; item_id: string; name: string; price_delta_paise: number; is_default: boolean; available: boolean; sort: number };
type GroupLink = { item_id: string; group_id: string; sort: number };
type Option = { id: string; group_id: string; name: string; price_paise: number; price_by_size: Record<string, number> | null; available: boolean; is_default: boolean; sort: number };
type Group = { id: string; name: string; kind: string; min_select: number; max_select: number; allow_quantity: boolean; max_qty: number; rule: Record<string, unknown> | null; sort: number; options: Option[] };
type CartLine = { key: string; item: MenuItem; variant: Variant | null; optionIds: string[]; optionNames: string[]; quantity: number; unitPrice: number; instructions: string };
const inr = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);

function visibleGroupsFor(variant: Variant | null, groups: Group[], counts: Record<string, number>) {
  return groups.filter(group => {
    const variants = Array.isArray(group.rule?.variantNames) ? group.rule?.variantNames as string[] : [];
    if (variants.length && !variants.some(name => name.toLowerCase() === (variant?.name ?? "").toLowerCase())) return false;
    const required = Array.isArray(group.rule?.whenOptionIds) ? group.rule?.whenOptionIds as string[] : [];
    if (required.length && !required.some(id => (counts[id] ?? 0) > 0)) return false;
    return true;
  });
}

export default function CashierPosPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [links, setLinks] = useState<GroupLink[]>([]);
  const [branchId, setBranchId] = useState("");
  const [orderType, setOrderType] = useState<"dine_in" | "takeaway">("dine_in");
  const [tableCode, setTableCode] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [variantId, setVariantId] = useState("");
  const [optionCounts, setOptionCounts] = useState<Record<string, number>>({});
  const [itemQuantity, setItemQuantity] = useState(1);
  const [itemInstructions, setItemInstructions] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ orderNo: number; total: number; type: string } | null>(null);
  const posRequestRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const load = useCallback(async () => {
    const s = getSupabaseBrowserClient();
    if (!s) { router.replace("/login"); return; }
    const { data: auth } = await s.auth.getSession();
    if (!auth.session) { router.replace("/login"); return; }
    const { data: ctx, error: ctxError } = await s.rpc("get_my_tapmenu_context");
    const c = (ctx ?? {}) as { disabled?: boolean; memberships?: Membership[] };
    const m = c.memberships?.[0];
    if (ctxError || c.disabled || !m || m.role !== "cashier") {
      router.replace("/login");
      return;
    }
    setRestaurant(m);
    const [b, t, cat, items, vars, groupLinks, groupRows, optionRows] = await Promise.all([
      s.from("branches").select("id,name").eq("restaurant_id", m.restaurant_id).eq("active", true).order("name"),
      s.from("tables").select("id,code,label,branch_id").eq("restaurant_id", m.restaurant_id).eq("active", true).order("code"),
      s.from("menu_categories").select("id,name,sort").eq("restaurant_id", m.restaurant_id).eq("active", true).order("sort"),
      s.from("menu_items").select("id,category_id,name,description,base_price_paise,image_url,available").eq("restaurant_id", m.restaurant_id).eq("available", true).order("sort"),
      s.from("menu_item_variants").select("id,item_id,name,price_delta_paise,is_default,available,sort").eq("restaurant_id", m.restaurant_id).eq("available", true).order("sort"),
      s.from("menu_item_customization_groups").select("item_id,group_id,sort").eq("restaurant_id", m.restaurant_id).order("sort"),
      s.from("customization_groups").select("id,name,kind,min_select,max_select,allow_quantity,max_qty,rule,sort").eq("restaurant_id", m.restaurant_id).order("sort"),
      s.from("customization_options").select("id,group_id,name,price_paise,price_by_size,available,is_default,sort").eq("restaurant_id", m.restaurant_id).eq("available", true).order("sort")
    ]);
    const failure = b.error || t.error || cat.error || items.error || vars.error || groupLinks.error || groupRows.error || optionRows.error;
    if (failure) { setError(failure.message); setLoading(false); return; }
    const nextBranches = (b.data ?? []) as Branch[];
    setBranches(nextBranches);
    setTables((t.data ?? []) as Table[]);
    setCategories((cat.data ?? []) as Category[]);
    setMenuItems((items.data ?? []) as MenuItem[]);
    setVariants((vars.data ?? []) as Variant[]);
    setLinks((groupLinks.data ?? []) as GroupLink[]);
    const options = (optionRows.data ?? []) as Option[];
    setGroups(((groupRows.data ?? []) as Omit<Group, "options">[]).map(g => ({ ...g, options: options.filter(o => o.group_id === g.id) })));
    setBranchId(current => current || nextBranches[0]?.id || "");
    setLoading(false);
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const branchTables = useMemo(() => tables.filter(t => t.branch_id === branchId), [tables, branchId]);
  const filteredItems = useMemo(() => menuItems.filter(item =>
    (categoryId === "all" || item.category_id === categoryId) &&
    (item.name + " " + item.description).toLowerCase().includes(search.trim().toLowerCase())
  ), [menuItems, categoryId, search]);

  const editingVariants = editing ? variants.filter(v => v.item_id === editing.id) : [];
  const selectedVariant = editingVariants.find(v => v.id === variantId) ?? null;
  const editingGroups = editing ? groups.filter(g => links.some(link => link.item_id === editing.id && link.group_id === g.id)).sort((a, b) => a.sort - b.sort) : [];
  const visibleGroups = editing ? visibleGroupsFor(selectedVariant, editingGroups, optionCounts) : [];
  const optionPrice = (option: Option, variant: Variant | null) => {
    const bySize = option.price_by_size ?? {};
    return bySize[(variant?.name ?? "").toLowerCase()] ?? option.price_paise;
  };
  const editingPrice = editing ? editing.base_price_paise + (selectedVariant?.price_delta_paise ?? 0) + visibleGroups.flatMap(g => g.options).filter(o => (optionCounts[o.id] ?? 0) > 0).reduce((sum, o) => sum + optionPrice(o, selectedVariant) * (optionCounts[o.id] ?? 0), 0) : 0;
  const estimatedSubtotal = cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  function openItem(item: MenuItem) {
    const itemVariants = variants.filter(v => v.item_id === item.id);
    const itemGroups = groups.filter(g => links.some(link => link.item_id === item.id && link.group_id === g.id));
    const defaults: Record<string, number> = {};
    for (const group of itemGroups) for (const option of group.options) if (option.is_default) defaults[option.id] = 1;
    setEditing(item);
    setVariantId(itemVariants.find(v => v.is_default)?.id ?? itemVariants[0]?.id ?? "");
    setOptionCounts(defaults);
    setItemQuantity(1);
    setItemInstructions("");
    setError("");
  }

  function changeOption(group: Group, option: Option, direction: 1 | -1) {
    setOptionCounts(current => {
      const next = { ...current };
      const currentCount = next[option.id] ?? 0;
      if (group.allow_quantity) {
        const groupCount = group.options.reduce((sum, item) => sum + (next[item.id] ?? 0), 0);
        if (direction > 0 && (currentCount >= group.max_qty || (group.max_select > 0 && groupCount >= group.max_select))) return current;
        next[option.id] = Math.max(0, currentCount + direction);
      } else if (group.max_select === 1) {
        for (const item of group.options) delete next[item.id];
        if (direction > 0) next[option.id] = 1;
      } else {
        next[option.id] = direction > 0 ? (currentCount ? 0 : 1) : 0;
      }
      return next;
    });
  }

  function addConfiguredItem() {
    if (!editing) return;
    if (editingVariants.length && !selectedVariant) { setError("Choose an available size or variant."); return; }
    for (const group of visibleGroups) {
      const count = group.options.reduce((sum, option) => sum + (optionCounts[option.id] ?? 0), 0);
      if (count < group.min_select || (group.max_select > 0 && count > group.max_select)) {
        setError("Complete the required choices for " + group.name + ".");
        return;
      }
    }
    const optionIds = visibleGroups.flatMap(group => group.options.flatMap(option => Array.from({ length: optionCounts[option.id] ?? 0 }, () => option.id)));
    const optionNames = visibleGroups.flatMap(group => group.options.filter(option => (optionCounts[option.id] ?? 0) > 0).map(option => option.name + ((optionCounts[option.id] ?? 0) > 1 ? " × " + optionCounts[option.id] : "")));
    const key = [editing.id, selectedVariant?.id ?? "", ...[...optionIds].sort(), itemInstructions.trim()].join(":");
    const line: CartLine = { key, item: editing, variant: selectedVariant, optionIds, optionNames, quantity: itemQuantity, unitPrice: editingPrice, instructions: itemInstructions.trim() };
    setCart(current => {
      const found = current.findIndex(existing => existing.key === key && existing.instructions === line.instructions);
      if (found < 0) return [...current, line];
      return current.map((existing, index) => index === found ? { ...existing, quantity: Math.min(50, existing.quantity + itemQuantity) } : existing);
    });
    setEditing(null);
  }

  function updateCartQuantity(key: string, delta: number) {
    setCart(current => current.flatMap(line => {
      if (line.key !== key) return [line];
      const quantity = line.quantity + delta;
      return quantity <= 0 ? [] : [{ ...line, quantity: Math.min(50, quantity) }];
    }));
  }

  async function createOrder() {
    if (!restaurant || !branchId || !cart.length || busy) return;
    if (orderType === "dine_in" && !tableCode) { setError("Choose a table for Dine-in."); return; }
    if (customerPhone && !/^[0-9+ -]{8,20}$/.test(customerPhone.trim())) { setError("Enter a valid customer phone number or leave it blank."); return; }
    const s = getSupabaseBrowserClient();
    if (!s) return;
    setBusy(true); setError("");
    const payload = {
      p_restaurant_id: restaurant.restaurant_id,
      p_branch_id: branchId,
      p_order_type: orderType,
      p_table_code: orderType === "dine_in" ? tableCode : "",
      p_items: cart.map(line => ({
        menu_item_id: line.item.id,
        variant_id: line.variant?.id ?? null,
        option_ids: line.optionIds,
        quantity: line.quantity,
        instructions: line.instructions
      })),
      p_notes: orderNotes.trim(),
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim()
    };
    const fingerprint = JSON.stringify(payload);
    if (!posRequestRef.current || posRequestRef.current.fingerprint !== fingerprint) {
      posRequestRef.current = { fingerprint, key: "pos-" + crypto.randomUUID() };
    }
    const { data, error: rpcError } = await s.rpc("cashier_create_pos_order", {
      ...payload,
      p_client_key: posRequestRef.current.key
    });
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    const result = (data ?? {}) as { order_no?: number; total_paise?: number; status?: string };
    if (!result.order_no || result.status !== "accepted") { setError("The order response could not be verified. Refresh the Cashier workspace before retrying."); return; }
    posRequestRef.current = null;
    setSuccess({ orderNo: result.order_no, total: result.total_paise ?? estimatedSubtotal, type: orderType });
    setCart([]);
  }

  if (loading) return <main className="pos-loading"><LoaderCircle className="pos-spin" /> Loading POS…</main>;

  if (success) return <main className="pos-page"><PortalMobileNav /><section className="pos-success"><div className="pos-success-icon"><Check size={30} /></div><span>TAPMENU · ORDER CREATED</span><h1>Order #{success.orderNo}</h1><p>{success.type === "takeaway" ? "Takeaway" : "Dine-in"} order has been sent to Kitchen.</p><strong>{inr(success.total)}</strong><small>Final total calculated by TapMenu server</small><div><button type="button" onClick={() => router.push("/cashier#billing")}>Go to billing</button><button type="button" className="pos-secondary" onClick={() => { setSuccess(null); setOrderNotes(""); setCustomerName(""); setCustomerPhone(""); setTableCode(""); }}>Create another order</button></div></section></main>;

  return <main className="pos-page">
    <PortalMobileNav />
    <section className="pos-main">
      <header className="pos-header"><div><button className="pos-back" type="button" onClick={() => router.push("/cashier")}><ArrowLeft size={15} /> Cashier workspace</button><span>TAPMENU · COUNTER POS</span><h1>Create an order</h1><p>Server-priced walk-in orders sent straight to Kitchen.</p></div><div className="pos-header-chip"><ShoppingBag size={16} /> {cartCount} items</div></header>
      {error && <div className="pos-alert" role="alert">{error}<button type="button" onClick={() => setError("")}><X size={14} /></button></div>}
      <div className="pos-layout">
        <section className="pos-catalog">
          <div className="pos-order-options">
            <div className="pos-mode-switch"><button type="button" className={orderType === "dine_in" ? "active" : ""} onClick={() => { setOrderType("dine_in"); setError(""); }}>Dine-in</button><button type="button" className={orderType === "takeaway" ? "active" : ""} onClick={() => { setOrderType("takeaway"); setError(""); }}>Takeaway</button></div>
            <label>Branch<select value={branchId} onChange={e => { setBranchId(e.target.value); setTableCode(""); }}><option value="">Select branch</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            {orderType === "dine_in" && <label>Table<select value={tableCode} onChange={e => setTableCode(e.target.value)}><option value="">Select table</option>{branchTables.map(t => <option key={t.id} value={t.code}>{t.label || t.code}</option>)}</select></label>}
          </div>
          <div className="pos-catalog-heading"><div><span>MENU</span><h2>Choose items</h2></div><label className="pos-search"><Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search dishes…" /></label></div>
          <div className="pos-categories"><button type="button" className={categoryId === "all" ? "active" : ""} onClick={() => setCategoryId("all")}>All items</button>{categories.map(c => <button key={c.id} type="button" className={categoryId === c.id ? "active" : ""} onClick={() => setCategoryId(c.id)}>{c.name}</button>)}</div>
          {filteredItems.length === 0 ? <div className="pos-empty">No available menu items in this category.</div> : <div className="pos-item-grid">{filteredItems.map(item => {
            const itemVariants = variants.filter(v => v.item_id === item.id);
            const itemGroups = groups.filter(g => links.some(link => link.item_id === item.id && link.group_id === g.id));
            return <button className="pos-menu-card" type="button" key={item.id} onClick={() => openItem(item)}><span className="pos-menu-image">{item.image_url ? <img src={item.image_url} alt="" /> : <ShoppingBag size={23} />}</span><span className="pos-menu-copy"><strong>{item.name}</strong><small>{itemVariants.length ? "Variants available" : itemGroups.length ? "Customise item" : "Add to order"}</small><b>{inr(item.base_price_paise)}</b></span><Plus size={16} /></button>;
          })}</div>}
        </section>
        <aside className="pos-cart-panel"><div className="pos-cart-heading"><div><span>CURRENT ORDER</span><h2>Your cart</h2></div><span>{cartCount}</span></div>
          {cart.length === 0 ? <div className="pos-cart-empty"><ShoppingBag size={25} /><p>Add menu items to start this order.</p></div> : <div className="pos-cart-lines">{cart.map(line => <article key={line.key + line.instructions}><div className="pos-cart-line-top"><div><strong>{line.item.name}{line.variant ? " · " + line.variant.name : ""}</strong><small>{line.optionNames.join(", ") || "Standard"}</small>{line.instructions && <small>Note: {line.instructions}</small>}</div><b>{inr(line.unitPrice * line.quantity)}</b></div><div className="pos-qty-control"><button type="button" aria-label="Decrease quantity" onClick={() => updateCartQuantity(line.key, -1)}><Minus size={13} /></button><span>{line.quantity}</span><button type="button" aria-label="Increase quantity" onClick={() => updateCartQuantity(line.key, 1)}><Plus size={13} /></button><button type="button" className="pos-remove" onClick={() => setCart(current => current.filter(item => item.key !== line.key || item.instructions !== line.instructions))}><Trash2 size={13} /></button></div></article>)}</div>}
          <div className="pos-cart-footer"><label>Customer name (optional)<input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Walk-in customer" maxLength={120} /></label><label>Phone (optional)<input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} inputMode="tel" placeholder="Customer phone" maxLength={20} /></label><label>Order note (optional)<textarea value={orderNotes} onChange={e => setOrderNotes(e.target.value)} placeholder="Special instructions for Kitchen" rows={2} maxLength={1000} /></label><div className="pos-total"><span>Estimated subtotal</span><strong>{inr(estimatedSubtotal)}</strong></div><small className="pos-server-note">Taxes, service charges and final pricing are recalculated securely by TapMenu.</small><button className="pos-submit" type="button" disabled={busy || !cart.length || !branchId || (orderType === "dine_in" && !tableCode)} onClick={() => void createOrder()}>{busy ? <><LoaderCircle className="pos-spin" size={16} /> Creating…</> : <>Send order to Kitchen <ChevronDown size={15} /></>}</button></div>
        </aside>
      </div>
    </section>
    {editing && <div className="pos-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setEditing(null); }}><section className="pos-item-modal" role="dialog" aria-modal="true" aria-labelledby="pos-item-title"><header><div><span>MENU CUSTOMISATION</span><h2 id="pos-item-title">{editing.name}</h2></div><button type="button" onClick={() => setEditing(null)} aria-label="Close customisation"><X size={18} /></button></header><div className="pos-modal-body">
      {editingVariants.length > 0 && <fieldset><legend>Choose size / variant</legend>{editingVariants.map(v => <label className="pos-choice" key={v.id}><input type="radio" name="pos-variant" checked={variantId === v.id} onChange={() => setVariantId(v.id)} /><span>{v.name}</span><b>{v.price_delta_paise >= 0 ? "+" : "−"}{inr(Math.abs(v.price_delta_paise))}</b></label>)}</fieldset>}
      {visibleGroups.map(group => <fieldset key={group.id}><legend>{group.name} {group.min_select > 0 ? <em>Required · choose {group.min_select}{group.max_select > 1 ? "–" + group.max_select : ""}</em> : <em>Optional</em>}</legend>{group.options.map(option => <div className="pos-option-row" key={option.id}><label><input type={group.max_select === 1 && !group.allow_quantity ? "radio" : "checkbox"} name={"group-" + group.id} checked={(optionCounts[option.id] ?? 0) > 0} onChange={e => changeOption(group, option, e.target.checked ? 1 : -1)} /><span>{option.name}</span><b>{optionPrice(option, selectedVariant) > 0 ? "+" + inr(optionPrice(option, selectedVariant)) : "Included"}</b></label>{group.allow_quantity && <div className="pos-qty-control"><button type="button" onClick={() => changeOption(group, option, -1)}><Minus size={12} /></button><span>{optionCounts[option.id] ?? 0}</span><button type="button" onClick={() => changeOption(group, option, 1)}><Plus size={12} /></button></div>}</div>)}</fieldset>)}
      <label className="pos-instructions">Item note (optional)<input value={itemInstructions} onChange={e => setItemInstructions(e.target.value)} maxLength={300} placeholder="e.g. less spicy" /></label><div className="pos-modal-bottom"><div><span>Unit price</span><strong>{inr(editingPrice)}</strong></div><div className="pos-qty-control"><button type="button" onClick={() => setItemQuantity(v => Math.max(1, v - 1))}><Minus size={13} /></button><span>{itemQuantity}</span><button type="button" onClick={() => setItemQuantity(v => Math.min(50, v + 1))}><Plus size={13} /></button></div></div>
      {error && <p className="pos-modal-error">{error}</p>}<button className="pos-submit" type="button" onClick={addConfiguredItem}>Add to cart · {inr(editingPrice * itemQuantity)}</button>
    </div></section></div>}
  </main>;
}
