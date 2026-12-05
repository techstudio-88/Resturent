"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChefHat, CirclePlus, Download, Pencil, Plus, QrCode, Search, SlidersHorizontal, Utensils, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";
import { PortalMobileNav } from "@/components/portal-navigation";

type Category = Tables<"menu_categories">;
type MenuItem = Tables<"menu_items">;
type Membership = { restaurant_id: string; slug: string; name: string; role: string };
type Station = { id: string; name: string };
type StockItem = Tables<"inventory_items">;
type Recipe = Tables<"menu_item_recipes">;
type MenuVariant = Tables<"menu_item_variants">;
type CustomGroup = Tables<"customization_groups">;
type CustomOption = Tables<"customization_options">;
type RecipeDraft = { inventory_item_id: string; quantity_per_item: string };

const inr = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
const foodPreferences = [
  { value: "vegetarian", label: "Vegetarian", short: "Veg", icon: "●" },
  { value: "non_vegetarian", label: "Non-Vegetarian", short: "Non-Veg", icon: "●" },
  { value: "vegan", label: "Vegan", short: "Vegan", icon: "✳" },
  { value: "jain", label: "Jain", short: "Jain", icon: "◈" },
  { value: "contains_egg", label: "Contains Egg", short: "Egg", icon: "◉" },
  { value: "unspecified", label: "Not specified", short: "Not set", icon: "—" },
] as const;
const spiceLevels = [
  { value: "none", label: "No spice", short: "No spice", peppers: 0 },
  { value: "mild", label: "Mild", short: "Mild", peppers: 1 },
  { value: "medium", label: "Medium", short: "Medium", peppers: 2 },
  { value: "hot", label: "Hot", short: "Hot", peppers: 3 },
  { value: "extra_hot", label: "Extra hot", short: "Extra hot", peppers: 4 },
  { value: "unspecified", label: "Not specified", short: "Not set", peppers: 0 },
] as const;
const preferenceLabel = (value: string) => foodPreferences.find(option => option.value === value)?.short ?? "Not set";
const spiceLabel = (value: string) => spiceLevels.find(option => option.value === value)?.short ?? "Not set";
type MenuPreset = { label:string; keywords:string[]; sizes:string[]; addons:{name:string;price:number}[] };
const customizationPresets:MenuPreset[] = [
 {label:"Pizza",keywords:["pizza"],sizes:["Small","Medium","Large"],addons:[{name:"Extra Cheese",price:40},{name:"Olives",price:25},{name:"Jalapeños",price:20},{name:"Mushrooms",price:30},{name:"Sweet Corn",price:25},{name:"Paneer",price:45}]},
 {label:"Roti / Naan",keywords:["roti","naan","kulcha","paratha"],sizes:["Half","Full"],addons:[{name:"Butter",price:15},{name:"Extra Ghee",price:15},{name:"Cheese",price:35}]},
 {label:"Beverage",keywords:["drink","juice","shake","coffee","tea","lassi"],sizes:["Small","Medium","Large"],addons:[{name:"Extra Ice",price:0},{name:"Less Sugar",price:0},{name:"Extra Shot",price:35}]},
 {label:"Pasta",keywords:["pasta","macaroni"],sizes:["Small","Regular","Large"],addons:[{name:"Extra Cheese",price:35},{name:"Mushrooms",price:30},{name:"Olives",price:25},{name:"Jalapeños",price:20}]},
 {label:"Burger / Sandwich",keywords:["burger","sandwich","wrap"],sizes:["Single","Double"],addons:[{name:"Extra Cheese",price:25},{name:"Extra Patty",price:60},{name:"Jalapeños",price:15}]},
 {label:"Rice / Biryani",keywords:["rice","biryani","pulao"],sizes:["Half","Full"],addons:[{name:"Raita",price:25},{name:"Extra Gravy",price:30},{name:"Boiled Egg",price:20}]},
];


export default function MenuManagementPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeItem, setRecipeItem] = useState<MenuItem | null>(null);
  const [recipeDraft, setRecipeDraft] = useState<RecipeDraft[]>([]);
  const [recipeSaving, setRecipeSaving] = useState(false);
  const canManage = ["owner", "manager"].includes(restaurant?.role ?? "");
  const [activeCategory, setActiveCategory] = useState("all");
  const [displayLimit, setDisplayLimit] = useState(24);
  const [search, setSearch] = useState("");
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [foodPreferenceFilter, setFoodPreferenceFilter] = useState("all");
  const [spiceFilter, setSpiceFilter] = useState("all");
  const [foodPreference, setFoodPreference] = useState("unspecified");
  const [spiceLevel, setSpiceLevel] = useState("medium");
  const [customTagsText, setCustomTagsText] = useState("");
  const [qrPreviewOpen, setQrPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyItemIds, setBusyItemIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<"item" | "category" | "edit" | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [itemImageUrl, setItemImageUrl] = useState("");
  const [itemImageFile, setItemImageFile] = useState<File | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [itemPrice, setItemPrice] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [prepMinutes, setPrepMinutes] = useState("10");
  const [customItem, setCustomItem] = useState<MenuItem | null>(null);
  const [variantDrafts, setVariantDrafts] = useState<{id?:string;name:string;price:string}[]>([]);
  const [customGroups, setCustomGroups] = useState<CustomGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [addonGroupName, setAddonGroupName] = useState("Add-ons");
  const [addonKind, setAddonKind] = useState<"single"|"multiple">("multiple");
  const [addonRequired, setAddonRequired] = useState(false);
  const [addonAllowQuantity, setAddonAllowQuantity] = useState(true);
  const [addonOptions, setAddonOptions] = useState<{id?:string;name:string;price:string;available:boolean;is_default:boolean}[]>([{name:"",price:"0",available:true,is_default:false}]);
  const [customSaving, setCustomSaving] = useState(false);

  const loadMenu = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    setLoading(true);
    setError("");
    const { data: context, error: contextError } = await supabase.rpc("get_my_tapmenu_context");
    if (contextError) { setError(contextError.message); setLoading(false); return; }
    const ctx = (context ?? {}) as { disabled?: boolean; memberships?: Membership[] };
    const membership = ctx.memberships?.[0] ?? null;
    if (ctx.disabled || !membership) { setError("No active restaurant workspace is linked to this account."); setLoading(false); return; }
    if ((membership as {status?:string}).status === "suspended") { router.replace("/billing?workspace=suspended"); return; }
    setRestaurant(membership);
    const [categoryResult, itemResult, stationResult, inventoryResult, recipeResult] = await Promise.all([
      supabase.from("menu_categories").select("*").eq("restaurant_id", membership.restaurant_id).order("sort"),
      supabase.from("menu_items").select("*").eq("restaurant_id", membership.restaurant_id).order("sort"),
      supabase.from("kitchen_stations").select("id,name").eq("restaurant_id", membership.restaurant_id).eq("active", true).order("sort"),
      supabase.from("inventory_items").select("*").eq("restaurant_id", membership.restaurant_id).eq("active", true).order("name"),
      supabase.from("menu_item_recipes").select("*").eq("restaurant_id", membership.restaurant_id),
    ]);
    if (categoryResult.error || itemResult.error || stationResult.error || inventoryResult.error || recipeResult.error) {
      setError(categoryResult.error?.message || itemResult.error?.message || stationResult.error?.message || inventoryResult.error?.message || recipeResult.error?.message || "Unable to load menu.");
    } else {
      setCategories(categoryResult.data ?? []);
      setItems(itemResult.data ?? []);
      setStations(stationResult.data ?? []);
      setStockItems(inventoryResult.data ?? []);
      setRecipes(recipeResult.data ?? []);
      setItemCategory(current => current || categoryResult.data?.[0]?.id || "");
    }
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) router.replace("/login");
      else void loadMenu();
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
    });
    return () => subscription.unsubscribe();
  }, [loadMenu, router]);

  const visibleItems = useMemo(() => items.filter(item =>
    (activeCategory === "all" || item.category_id === activeCategory) &&
    (!featuredOnly || item.featured) &&
    (foodPreferenceFilter === "all" || item.food_preference === foodPreferenceFilter) &&
    (spiceFilter === "all" || item.spice_level === spiceFilter) &&
    (item.name.toLowerCase().includes(search.toLowerCase()) || (item.description ?? "").toLowerCase().includes(search.toLowerCase()) || (item.custom_tags ?? []).some(tag => tag.toLowerCase().includes(search.toLowerCase())))
  ), [items, activeCategory, search, featuredOnly, foodPreferenceFilter, spiceFilter]);

  useEffect(() => { setDisplayLimit(24); }, [activeCategory, search, featuredOnly, foodPreferenceFilter, spiceFilter]);

  const customTagSuggestions = useMemo(() => Array.from(new Set(items.flatMap(item => item.custom_tags ?? []))).sort((a,b) => a.localeCompare(b)), [items]);

  function exportMenu() {
    const safe = (value: string | number) => {
      const raw = String(value).replace(/[\r\n]+/g, " ");
      const protectedValue = /^[=+@\-]/.test(raw) ? `'${raw}` : raw;
      return `"${protectedValue.replace(/"/g, '""')}"`;
    };
    const rows = [["Item", "Description", "Category", "Price INR", "Prep minutes", "Food preference", "Spice level", "Custom tags", "Availability", "Kitchen station", "Ingredient cost INR", "Food cost percent"],
      ...visibleItems.map(item => {
        const cost = recipeCost(item.id);
        return [item.name, item.description ?? "", categories.find(row => row.id === item.category_id)?.name ?? "Uncategorised",
          (item.base_price_paise / 100).toFixed(2), item.prep_minutes, preferenceLabel(item.food_preference), spiceLabel(item.spice_level),
          (item.custom_tags ?? []).join(" | "), item.available ? "Available" : "Unavailable",
          stations.find(row => row.id === item.station_id)?.name ?? "Unassigned", (cost / 100).toFixed(2),
          item.base_price_paise > 0 ? (cost / item.base_price_paise * 100).toFixed(1) : "0"];
      })];
    const csv = rows.map(row => row.map(safe).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url;
    link.download = "tapmenu-menu-catalog.csv"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function toggleAvailability(item: MenuItem) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant) return;
    setNotice("");
    if (busyItemIds.includes(item.id)) return;
    setBusyItemIds(current => [...current, item.id]);
    const { data, error: updateError } = await supabase.from("menu_items")
      .update({ available: !item.available })
      .eq("id", item.id)
      .eq("restaurant_id", restaurant.restaurant_id)
      .select("id,available")
      .maybeSingle();
    setBusyItemIds(current => current.filter(id => id !== item.id));
    if (updateError) { setNotice(updateError.message); return; }
    if (!data) { setNotice("Your account does not have permission to change menu availability."); return; }
    setItems(current => current.map(row => row.id === item.id ? { ...row, available: data.available } : row));
  }

  async function toggleFeatured(item: MenuItem) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant || !canManage || busyItemIds.includes(item.id)) return;
    setNotice("");
    setBusyItemIds(current => [...current, item.id]);
    const { data, error: updateError } = await supabase.from("menu_items")
      .update({ featured: !item.featured })
      .eq("id", item.id)
      .eq("restaurant_id", restaurant.restaurant_id)
      .select("id,featured")
      .maybeSingle();
    setBusyItemIds(current => current.filter(id => id !== item.id));
    if (updateError) { setNotice(updateError.message); return; }
    if (!data) { setNotice("Your account does not have permission to update Best Seller status."); return; }
    setItems(current => current.map(row => row.id === item.id ? { ...row, featured: data.featured } : row));
    setNotice(data.featured ? "Marked as Best Seller." : "Best Seller label removed.");
  }

  async function assignStation(item: MenuItem, stationId: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant) return;
    setNotice("");
    if (busyItemIds.includes(item.id)) return;
    setBusyItemIds(current => [...current, item.id]);
    const { data, error: updateError } = await supabase.from("menu_items")
      .update({ station_id: stationId || null })
      .eq("id", item.id).eq("restaurant_id", restaurant.restaurant_id)
      .select("id,station_id").maybeSingle();
    setBusyItemIds(current => current.filter(id => id !== item.id));
    if (updateError) { setNotice(updateError.message); return; }
    if (!data) { setNotice("Your account does not have permission to assign this station."); return; }
    setItems(current => current.map(row => row.id === item.id ? { ...row, station_id: data.station_id } : row));
    setNotice("Kitchen station assignment saved.");
  }

  function openRecipe(item: MenuItem) {
    const current = recipes.filter(row => row.menu_item_id === item.id);
    setRecipeDraft(current.map(row => ({ inventory_item_id: row.inventory_item_id, quantity_per_item: String(row.quantity_per_item) })));
    setRecipeItem(item);
    setNotice("");
  }

  function recipeCost(itemId: string) {
    return recipes.filter(row => row.menu_item_id === itemId).reduce((total, row) => {
      const stock = stockItems.find(value => value.id === row.inventory_item_id);
      return total + (stock ? Number(row.quantity_per_item) * stock.cost_per_unit_paise : 0);
    }, 0);
  }

  async function saveRecipe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant || !recipeItem) return;
    const payload = recipeDraft.filter(row => row.inventory_item_id && Number(row.quantity_per_item) > 0)
      .map(row => ({ inventory_item_id: row.inventory_item_id, quantity_per_item: Number(row.quantity_per_item) }));
    if (payload.length !== recipeDraft.length) { setNotice("Choose a stock item and enter a quantity greater than zero for every row."); return; }
    if (new Set(payload.map(row => row.inventory_item_id)).size !== payload.length) { setNotice("Each stock item can appear only once. Update its existing quantity instead."); return; }
    setRecipeSaving(true); setNotice("");
    const { data, error: saveError } = await supabase.rpc("staff_save_menu_recipe", {
      p_menu_item_id: recipeItem.id,
      p_ingredients: payload,
    });
    setRecipeSaving(false);
    if (saveError) { setNotice(saveError.message); return; }
    const saved = (Array.isArray(data) ? data : []) as { inventory_item_id: string; quantity_per_item: number }[];
    setRecipes(current => [
      ...current.filter(row => row.menu_item_id !== recipeItem.id),
      ...saved.map(row => ({
        id: `${recipeItem.id}-${row.inventory_item_id}`,
        restaurant_id: restaurant.restaurant_id,
        menu_item_id: recipeItem.id,
        inventory_item_id: row.inventory_item_id,
        quantity_per_item: Number(row.quantity_per_item),
        created_at: new Date().toISOString(),
      })),
    ]);
    setRecipeItem(null);
    setNotice("Recipe and ingredient quantities saved.");
  }

  function openEdit(item: MenuItem) {
    setEditingItem(item);
    setItemName(item.name);
    setItemDescription(item.description ?? "");
    setItemImageUrl(item.image_url ?? "");
    setItemImageFile(null);
    setItemPrice((item.base_price_paise / 100).toFixed(2));
    setItemCategory(item.category_id);
    setPrepMinutes(String(item.prep_minutes ?? 10));
    setFoodPreference(item.food_preference ?? "unspecified");
    setSpiceLevel(item.spice_level ?? "unspecified");
    setCustomTagsText((item.custom_tags ?? []).join(", "));
    setModal("edit");
    setNotice("");
  }

  async function createItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant) return;
    const price = Number(itemPrice);
    const prep = Number(prepMinutes);
    if (!itemCategory) { setNotice("Choose a category before saving the menu item."); return; }
    if (!itemName.trim()) { setNotice("Enter a menu item name."); return; }
    let imageUrl = itemImageUrl.trim();
    if (imageUrl) {
      try {
        const parsedImageUrl = new URL(imageUrl);
        if (parsedImageUrl.protocol !== "https:" || !parsedImageUrl.hostname || parsedImageUrl.username || parsedImageUrl.password) throw new Error("Invalid image URL");
      } catch {
        setNotice("Use a valid HTTPS image URL, or leave the image field empty.");
        return;
      }
    }
    if (itemImageFile) {
      if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(itemImageFile.type) || itemImageFile.size > 5 * 1024 * 1024) {
        setNotice("Choose a JPG, PNG, WEBP or AVIF image up to 5 MB.");
        return;
      }
      setImageUploading(true);
      const extension = itemImageFile.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const storagePath = `${restaurant.restaurant_id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("tapmenu-menu-images").upload(storagePath, itemImageFile, { contentType: itemImageFile.type, upsert: false, cacheControl: "31536000" });
      setImageUploading(false);
      if (uploadError) { setNotice(`Image upload failed: ${uploadError.message}. The upload bucket or restaurant permission is not configured correctly.`); return; }
      imageUrl = supabase.storage.from("tapmenu-menu-images").getPublicUrl(storagePath).data.publicUrl;
    }
    const duplicateItem = items.some(row => row.id !== editingItem?.id && row.category_id === itemCategory && row.name.trim().toLocaleLowerCase() === itemName.trim().toLocaleLowerCase());
    if (duplicateItem) { setNotice("This menu category already contains an item with that name."); return; }
    if (!Number.isFinite(price) || price < 0 || price > 1000000 || !Number.isInteger(prep) || prep < 0 || prep > 1440) {
      setNotice("Enter a valid price and preparation time."); return;
    }
    setSaving(true); setNotice("");
    const customTags = Array.from(new Set(customTagsText.split(",").map(tag => tag.trim().replace(/\s+/g, " ")).filter(Boolean).map(tag => tag.slice(0, 24)))).slice(0, 8);
    if (customTagsText.split(",").filter(tag => tag.trim()).length > 8 || customTags.some(tag => tag.length < 2)) {
      setNotice("Add up to 8 custom tags. Each tag must contain at least 2 characters."); return;
    }
    const payload = { category_id:itemCategory, name:itemName.trim(), description:itemDescription.trim(), image_url:imageUrl || null, base_price_paise:Math.round(price*100), prep_minutes:prep, food_preference:foodPreference, spice_level:spiceLevel, custom_tags:customTags };
    const result = editingItem
      ? await supabase.from("menu_items").update(payload).eq("id",editingItem.id).eq("restaurant_id",restaurant.restaurant_id).select("id").maybeSingle()
      : await supabase.from("menu_items").insert({...payload,restaurant_id:restaurant.restaurant_id,available:true}).select("id").single();
    setSaving(false);
    if (result.error) { setNotice(result.error.message); return; }
    if (!result.data) { setNotice("This account cannot edit that menu item."); return; }
    const wasEditing = Boolean(editingItem);
    setItemName(""); setItemDescription(""); setItemImageUrl(""); setItemImageFile(null); setItemPrice(""); setEditingItem(null); setPrepMinutes("10"); setFoodPreference("unspecified"); setSpiceLevel("medium"); setCustomTagsText(""); setModal(null);
    setNotice(wasEditing ? "Menu item updated." : "Menu item added.");
    await loadMenu();
  }

  function resetAddonEditor(group:CustomGroup|null){setSelectedGroupId(group?.id??null);setAddonGroupName(group?.name??"Add-ons");setAddonKind(group?.max_select===1?"single":"multiple");setAddonRequired((group?.min_select??0)>0);setAddonAllowQuantity(group?.allow_quantity??true);setAddonOptions([{name:"",price:"0",available:true,is_default:false}]);}
  async function loadAddonGroup(group:CustomGroup){
    const supabase=getSupabaseBrowserClient();if(!supabase||!restaurant)return;
    setSelectedGroupId(group.id);setAddonGroupName(group.name);setAddonKind(group.max_select===1?"single":"multiple");setAddonRequired(group.min_select>0);setAddonAllowQuantity(group.allow_quantity);
    const {data,error}=await supabase.from("customization_options").select("*").eq("restaurant_id",restaurant.restaurant_id).eq("group_id",group.id).order("sort");
    if(error){setNotice(error.message);return;}
    setAddonOptions(((data??[]) as CustomOption[]).map(row=>({id:row.id,name:row.name,price:(row.price_paise/100).toFixed(2),available:row.available,is_default:row.is_default})));
  }
  async function openCustomizations(item:MenuItem){
    const supabase=getSupabaseBrowserClient();if(!supabase||!restaurant)return;setCustomItem(item);setNotice("");setSelectedGroupId(null);
    const [vr,lr]=await Promise.all([supabase.from("menu_item_variants").select("*").eq("restaurant_id",restaurant.restaurant_id).eq("item_id",item.id).order("sort"),supabase.from("menu_item_customization_groups").select("group_id,sort").eq("restaurant_id",restaurant.restaurant_id).eq("item_id",item.id).order("sort")]);
    if(vr.error||lr.error){setNotice(vr.error?.message||lr.error?.message||"Unable to load customization.");return;}
    setVariantDrafts(((vr.data??[]) as MenuVariant[]).map(row=>({id:row.id,name:row.name,price:(row.price_delta_paise/100).toFixed(2)})));
    const ids=(lr.data??[]).map(row=>row.group_id);
    if(!ids.length){setCustomGroups([]);resetAddonEditor(null);return;}
    const {data:groups,error}=await supabase.from("customization_groups").select("*").eq("restaurant_id",restaurant.restaurant_id).in("id",ids).order("sort");
    if(error){setNotice(error.message);return;}setCustomGroups((groups??[]) as CustomGroup[]);if(groups?.[0])await loadAddonGroup(groups[0] as CustomGroup);else resetAddonEditor(null);
  }
  async function saveCustomization(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const supabase=getSupabaseBrowserClient();if(!supabase||!restaurant||!customItem)return;
    const vs=variantDrafts.map(r=>({...r,name:r.name.trim(),price:Number(r.price)}));
    if(vs.some(r=>!r.name||!Number.isFinite(r.price)||r.price<0||r.price>1000000)){setNotice("Enter valid size names and prices.");return;}
    const opts=addonOptions.map(r=>({...r,name:r.name.trim(),price:Number(r.price)}));
    if(opts.some(r=>r.name&&(!Number.isFinite(r.price)||r.price<0||r.price>1000000))){setNotice("Enter valid add-on prices.");return;}
    const clean=opts.filter(r=>r.name);if(addonRequired&&!clean.length){setNotice("Add an option to this required group.");return;}
    setCustomSaving(true);setNotice("");
    const {data:oldV,error:readV}=await supabase.from("menu_item_variants").select("id").eq("restaurant_id",restaurant.restaurant_id).eq("item_id",customItem.id);
    if(readV){setCustomSaving(false);setNotice(readV.message);return;}
    const keepV=vs.filter(r=>r.id).map(r=>r.id as string);const dropV=(oldV??[]).map(r=>r.id).filter(id=>!keepV.includes(id));
    if(dropV.length){const {error}=await supabase.from("menu_item_variants").delete().in("id",dropV).eq("restaurant_id",restaurant.restaurant_id);if(error){setCustomSaving(false);setNotice(error.message);return;}}
    for(let i=0;i<vs.length;i++){const r=vs[i],payload={name:r.name,price_delta_paise:Math.round(r.price*100),available:true,is_default:i===0,sort:i};const result=r.id?await supabase.from("menu_item_variants").update(payload).eq("id",r.id).eq("restaurant_id",restaurant.restaurant_id).select("id").maybeSingle():await supabase.from("menu_item_variants").insert({...payload,item_id:customItem.id,restaurant_id:restaurant.restaurant_id}).select("id").single();if(result.error||!result.data){setCustomSaving(false);setNotice(result.error?.message||"Could not save size.");return;}}
    if(clean.length){
      const gp={name:addonGroupName.trim()||"Add-ons",kind:addonKind==="single"?"single":"addon",min_select:addonRequired?1:0,max_select:addonKind==="single"?1:clean.length,allow_quantity:addonAllowQuantity,sort:Math.max(0,customGroups.findIndex(g=>g.id===selectedGroupId))};
      let gid=selectedGroupId;
      if(gid){const {error}=await supabase.from("customization_groups").update(gp).eq("id",gid).eq("restaurant_id",restaurant.restaurant_id);if(error){setCustomSaving(false);setNotice(error.message);return;}}
      else{const {data,error}=await supabase.from("customization_groups").insert({...gp,restaurant_id:restaurant.restaurant_id}).select("id").single();if(error||!data){setCustomSaving(false);setNotice(error?.message||"Could not create group.");return;}gid=data.id;const {error:linkError}=await supabase.from("menu_item_customization_groups").insert({restaurant_id:restaurant.restaurant_id,item_id:customItem.id,group_id:gid,sort:customGroups.length});if(linkError){setCustomSaving(false);setNotice(linkError.message);return;}}
      const {data:oldO,error:readO}=await supabase.from("customization_options").select("id").eq("restaurant_id",restaurant.restaurant_id).eq("group_id",gid);if(readO){setCustomSaving(false);setNotice(readO.message);return;}
      const keepO=clean.filter(r=>r.id).map(r=>r.id as string);const dropO=(oldO??[]).map(r=>r.id).filter(id=>!keepO.includes(id));
      if(dropO.length){const {error}=await supabase.from("customization_options").delete().in("id",dropO).eq("restaurant_id",restaurant.restaurant_id);if(error){setCustomSaving(false);setNotice(error.message);return;}}
      for(let i=0;i<clean.length;i++){const r=clean[i],payload={name:r.name,price_paise:Math.round(r.price*100),available:r.available,is_default:r.is_default,sort:i,price_by_size:{}};const result=r.id?await supabase.from("customization_options").update(payload).eq("id",r.id).eq("restaurant_id",restaurant.restaurant_id).select("id").maybeSingle():await supabase.from("customization_options").insert({...payload,restaurant_id:restaurant.restaurant_id,group_id:gid}).select("id").single();if(result.error||!result.data){setCustomSaving(false);setNotice(result.error?.message||"Could not save option.");return;}}
    }else if(selectedGroupId){const {error}=await supabase.from("menu_item_customization_groups").delete().eq("restaurant_id",restaurant.restaurant_id).eq("item_id",customItem.id).eq("group_id",selectedGroupId);if(error){setCustomSaving(false);setNotice(error.message);return;}const {data:links,error:linksError}=await supabase.from("menu_item_customization_groups").select("id").eq("restaurant_id",restaurant.restaurant_id).eq("group_id",selectedGroupId);if(linksError){setCustomSaving(false);setNotice(linksError.message);return;}if(!links?.length){const {error:optionsError}=await supabase.from("customization_options").delete().eq("restaurant_id",restaurant.restaurant_id).eq("group_id",selectedGroupId);if(optionsError){setCustomSaving(false);setNotice(optionsError.message);return;}const {error:delError}=await supabase.from("customization_groups").delete().eq("id",selectedGroupId).eq("restaurant_id",restaurant.restaurant_id);if(delError){setCustomSaving(false);setNotice(delError.message);return;}}}
    setCustomSaving(false);setNotice("Sizes and add-ons updated.");await openCustomizations(customItem);
  }
  async function deleteAddonGroup(group:CustomGroup){const supabase=getSupabaseBrowserClient();if(!supabase||!restaurant||!customItem)return;if(!window.confirm("Delete this customization group from this dish?"))return;setCustomSaving(true);const {error:unlink}=await supabase.from("menu_item_customization_groups").delete().eq("restaurant_id",restaurant.restaurant_id).eq("item_id",customItem.id).eq("group_id",group.id);if(unlink){setCustomSaving(false);setNotice(unlink.message);return;}const {data:links,error:linksError}=await supabase.from("menu_item_customization_groups").select("id").eq("restaurant_id",restaurant.restaurant_id).eq("group_id",group.id);if(linksError){setCustomSaving(false);setNotice(linksError.message);return;}if(!links?.length){const {error:optionsError}=await supabase.from("customization_options").delete().eq("restaurant_id",restaurant.restaurant_id).eq("group_id",group.id);if(optionsError){setCustomSaving(false);setNotice(optionsError.message);return;}const {error}=await supabase.from("customization_groups").delete().eq("restaurant_id",restaurant.restaurant_id).eq("id",group.id);if(error){setCustomSaving(false);setNotice(error.message);return;}}setCustomSaving(false);const remaining=customGroups.filter(g=>g.id!==group.id);setCustomGroups(remaining);if(remaining[0])await loadAddonGroup(remaining[0]);else resetAddonEditor(null);setNotice("Customization group deleted.");}
  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant) return;
    if (!categoryName.trim()) { setNotice("Enter a category name."); return; }
    if (categories.some(category => category.name.trim().toLocaleLowerCase() === categoryName.trim().toLocaleLowerCase())) { setNotice("A category with this name already exists."); return; }
    setSaving(true); setNotice("");
    const { error: insertError } = await supabase.from("menu_categories").insert({
      restaurant_id: restaurant.restaurant_id,
      name: categoryName.trim(),
      sort: categories.length,
      active: true,
    });
    setSaving(false);
    if (insertError) { setNotice(insertError.message); return; }
    setCategoryName(""); setModal(null);
    setNotice("Category created.");
    await loadMenu();
  }

  return <main className="menu-page">
    <header className="menu-topbar">
      <button className="menu-back" onClick={() => router.push("/")}><ArrowLeft size={17}/> Workspace</button>
      <div className="menu-brand"><span><Utensils size={17}/></span> tapmenu<span className="menu-brand-dot">.</span></div>
      <div className="menu-workspace">{restaurant?.name ?? "Restaurant workspace"}</div>
    </header>
    <div className="menu-content">
      <div className="menu-heading">
        <div><div className="menu-eyebrow">MENU MANAGEMENT / CATALOG</div><h1>Your menu, <em>your way.</em></h1><p>Manage categories, keep availability current and shape what guests see.</p></div>
        <div className="menu-actions"><button className="menu-secondary" onClick={exportMenu} disabled={!visibleItems.length}><Download size={15}/> Export CSV</button>{canManage&&<><button className="menu-secondary" onClick={() => { setCategoryName(""); setModal("category"); }}><CirclePlus size={15}/> Add category</button><button className="menu-secondary" onClick={() => { if (restaurant?.slug) { setPreviewUrl(`${window.location.origin}/order/${restaurant.slug}`); setQrPreviewOpen(true); } }}><QrCode size={15}/> QR preview</button><button className="menu-primary" onClick={() => { setEditingItem(null); setItemName(""); setItemDescription(""); setItemImageUrl(""); setItemPrice(""); setItemCategory(categories[0]?.id ?? ""); setPrepMinutes("10"); setFoodPreference("unspecified"); setSpiceLevel("medium"); setCustomTagsText(""); setNotice(""); setModal("item"); }}><Plus size={16}/> Add menu item</button></>}</div>
      </div>
      <div className="menu-stats">
        <div><span>MENU ITEMS</span><strong>{loading ? "—" : items.length}</strong><small>Across all categories</small></div>
        <div><span>CATEGORIES</span><strong>{loading ? "—" : categories.length}</strong><small>Organised sections</small></div>
        <div><span>AVAILABLE NOW</span><strong>{loading ? "—" : items.filter(item => item.available).length}</strong><small>Visible to guests</small></div>
        <div><span>UNAVAILABLE</span><strong>{loading ? "—" : items.filter(item => !item.available).length}</strong><small>Temporarily hidden</small></div>
      </div>
      <section className="menu-catalog">
        <div className="catalog-head"><div><h2>Menu catalog</h2><p>{restaurant ? restaurant.name : "Your restaurant"} · Live database records</p></div><div className="menu-search"><Search size={16}/><input placeholder="Search dishes or descriptions" value={search} onChange={event => setSearch(event.target.value)}/><SlidersHorizontal size={15}/></div><button type="button" className={featuredOnly ? "menu-featured-filter active" : "menu-featured-filter"} aria-pressed={featuredOnly} onClick={() => setFeaturedOnly(value => !value)}>★ Best Seller only</button></div>
        <div className="menu-filter-row">
          <label>Food choice<select value={foodPreferenceFilter} onChange={event => setFoodPreferenceFilter(event.target.value)}><option value="all">All food types</option>{foodPreferences.filter(option => option.value !== "unspecified").map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <label>Spice level<select value={spiceFilter} onChange={event => setSpiceFilter(event.target.value)}><option value="all">All spice levels</option>{spiceLevels.filter(option => option.value !== "unspecified").map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          {(foodPreferenceFilter !== "all" || spiceFilter !== "all" || featuredOnly) && <button type="button" className="menu-clear-filters" onClick={() => { setFoodPreferenceFilter("all"); setSpiceFilter("all"); setFeaturedOnly(false); }}>Clear filters</button>}
        </div>
        <div className="category-tabs"><button className={activeCategory === "all" ? "selected" : ""} onClick={() => setActiveCategory("all")}>All items <span>{items.length}</span></button>{categories.map(category => <button key={category.id} className={activeCategory === category.id ? "selected" : ""} onClick={() => setActiveCategory(category.id)}>{category.name}<span>{items.filter(item => item.category_id === category.id).length}</span></button>)}</div>
        {notice && <div className="menu-notice">{notice}</div>}
        {error && <div className="menu-error">{error}</div>}
        {loading ? <div className="menu-item-list menu-skeleton-grid" aria-label="Loading menu items" aria-busy="true">{Array.from({length:4},(_,index)=><article className="menu-item-card menu-item-skeleton" key={index}><div className="menu-skeleton-art"/><div className="menu-skeleton-copy"><i/><i/><i/></div><div className="menu-skeleton-price"/><div className="menu-skeleton-controls"><i/><i/><i/></div></article>)}</div> :
          visibleItems.length === 0 ? <div className="menu-empty"><Utensils size={24}/><strong>No menu items found</strong><span>Add your first item or change the search filter.</span></div> :
          <div className="menu-item-list">{visibleItems.slice(0, displayLimit).map(item => {
            const category = categories.find(row => row.id === item.category_id);
            return <details className="menu-item-card menu-item-disclosure" key={item.id}>
              <summary className="menu-item-summary">
                <div className="menu-item-art">{item.image_url ? <img src={item.image_url} alt={item.name} loading="lazy" /> : <Utensils size={22}/>}</div>
                <div className="menu-item-copy"><div className="menu-item-category">{category?.name ?? "Uncategorised"} {item.featured && <span>BEST SELLER</span>}</div><h3>{item.name}</h3>
                  <span className="menu-item-expand-hint">Tap to view full details <span aria-hidden="true">⌄</span></span>
                </div>
                <div className="menu-item-summary-side">{canManage ? <button type="button" disabled={busyItemIds.includes(item.id)} aria-label={item.available ? "Make " + item.name + " unavailable" : "Make " + item.name + " available"} className={item.available ? "availability-toggle on menu-quick-availability" : "availability-toggle menu-quick-availability"} onClick={event => { event.preventDefault(); event.stopPropagation(); void toggleAvailability(item); }}><span/>{busyItemIds.includes(item.id) ? "Saving…" : item.available ? "Available" : "Unavailable"}</button> : <span className={item.available ? "menu-availability-pill is-open" : "menu-availability-pill"}>{item.available ? "Available" : "Unavailable"}</span>}</div>
              </summary>
              <div className="menu-item-detail"><div className="menu-detail-price">{inr(item.base_price_paise)}</div><div className="menu-detail-heading">{item.food_preference && item.food_preference !== "unspecified" ? preferenceLabel(item.food_preference) : "Food type not set"} · {spiceLabel(item.spice_level ?? "unspecified")} · {item.prep_minutes} min prep</div><p className="menu-item-description">{item.description || "No description added yet."}</p>
                <div className="menu-item-meta"><span>{item.available ? "Visible on guest menu" : "Hidden from guests"}</span><span>·</span><span>{category?.name ?? "Uncategorised"}</span></div>
                <div className="menu-item-tags">{(item.custom_tags ?? []).map(tag => <span className="menu-custom-tag" key={tag}>{tag}</span>)}</div>
                {canManage&&<div className="menu-item-controls">
                  <button type="button" className={item.featured ? "menu-featured-button active" : "menu-featured-button"} disabled={busyItemIds.includes(item.id)} onClick={() => void toggleFeatured(item)}>{item.featured ? "★ Best Seller" : "☆ Best Seller"}</button>
                  <button type="button" className="menu-edit-button" onClick={() => openEdit(item)}><Pencil size={13}/> Edit details</button>
                  <button type="button" className="menu-edit-button" onClick={() => void openCustomizations(item)}>Sizes & add-ons</button>
                  <button type="button" className="menu-recipe-button" onClick={() => openRecipe(item)}><ChefHat size={13}/> Recipe {recipes.some(row => row.menu_item_id === item.id) ? `· ${inr(recipeCost(item.id))} · ${item.base_price_paise > 0 ? Math.round(recipeCost(item.id) / item.base_price_paise * 100) : 0}%` : "· Not set"}</button>
                  <select className="menu-station-select" aria-label={`Kitchen station for ${item.name}`} disabled={busyItemIds.includes(item.id)} value={item.station_id ?? ""} onChange={event => void assignStation(item,event.target.value)}><option value="">No station</option>{stations.map(station=><option key={station.id} value={station.id}>{station.name}</option>)}</select>
                  <button type="button" disabled={busyItemIds.includes(item.id)} className={item.available ? "availability-toggle on" : "availability-toggle"} onClick={() => void toggleAvailability(item)}><span/>{item.available ? "Close dish" : "Make available"}</button>
                </div>}
              </div>
            </details>;
          })}</div>
        }
      {visibleItems.length > displayLimit && <div className="menu-load-more"><span>Showing {Math.min(displayLimit, visibleItems.length)} of {visibleItems.length} dishes</span><button type="button" onClick={() => setDisplayLimit(limit => Math.min(limit + 24, visibleItems.length))}>Load 24 more <Plus size={14}/></button></div>}
      </section>
      <footer className="menu-footer"><span>TapMenu · Restaurant OS</span><span>Changes are saved directly to your restaurant database.</span></footer>
    </div>
    {qrPreviewOpen && <div className="menu-modal-backdrop menu-qr-backdrop" onClick={() => setQrPreviewOpen(false)}><section className="menu-modal menu-qr-modal" onClick={event => event.stopPropagation()}><button className="menu-modal-close" onClick={() => setQrPreviewOpen(false)} aria-label="Close QR menu preview"><X size={18}/></button><div className="menu-modal-eyebrow">CUSTOMER EXPERIENCE / LIVE PREVIEW</div><h2>See your menu like a guest</h2><p>This preview uses your current menu records. Scan the QR code to open the public menu on another device.</p><div className="menu-qr-preview-layout"><div className="menu-qr-code"><QRCodeSVG value={previewUrl} size={156} level="M" includeMargin/><strong>Scan to view menu</strong><span>{restaurant?.name}</span><a href={previewUrl} target="_blank" rel="noreferrer">Open public menu <QrCode size={13}/></a></div><div className="menu-qr-live-menu"><div className="menu-qr-live-header"><span className="menu-modal-eyebrow">{restaurant?.name ?? "YOUR RESTAURANT"}</span><h3>Made with care.</h3><p>Freshly prepared, just for you.</p></div>{categories.filter(category => category.active).map(category => { const categoryItems = items.filter(item => item.category_id === category.id && item.available); return categoryItems.length ? <div className="menu-qr-live-category" key={category.id}><strong>{category.name}</strong>{categoryItems.map(item => <div className="menu-qr-live-item" key={item.id}><div><b>{item.name}</b><span>{[item.featured ? "Best Seller" : "", item.food_preference !== "unspecified" ? preferenceLabel(item.food_preference) : "", item.spice_level !== "unspecified" ? spiceLabel(item.spice_level) : "", ...(item.custom_tags ?? [])].filter(Boolean).join(" · ")}</span></div><strong>{inr(item.base_price_paise)}</strong></div>)}</div> : null; })}{!items.some(item => item.available) && <div className="menu-empty">No available dishes yet.</div>}</div></div></section></div>}
    {customItem && <div className="menu-modal-backdrop" onClick={() => setCustomItem(null)}><section className="menu-modal menu-custom-modal" onClick={event=>event.stopPropagation()}>
      <button className="menu-modal-close" onClick={()=>setCustomItem(null)} aria-label="Close"><X size={18}/></button>
      <div className="menu-modal-eyebrow">DISH CUSTOMISATION</div><h2>Sizes & add-ons · {customItem.name}</h2><p>Edit existing groups or create a new one. Saving updates the selected group instead of duplicating it.</p>
      <form onSubmit={saveCustomization}><h3>Quick setup · recommended presets</h3><div className="menu-preset-row">{customizationPresets.map(preset=><button type="button" key={preset.label} className="menu-preset-chip" onClick={()=>{setVariantDrafts(preset.sizes.map((name,index)=>({name,price:index===0?"0":index===1?"50":"100"})));setAddonGroupName(preset.label==="Roti / Naan"?"Bread add-ons":preset.label+" add-ons");setAddonKind("multiple");setAddonRequired(false);setAddonAllowQuantity(true);setAddonOptions(preset.addons.map(option=>({name:option.name,price:String(option.price),available:true,is_default:false})));setSelectedGroupId(null);setNotice(preset.label+" preset loaded. Review prices and save to apply.");}}><span>✦</span>{preset.label}</button>)}</div><p className="menu-preset-hint">Presets are editable suggestions. Review each price and remove anything your restaurant does not offer.</p><h3>Sizes / variants</h3>
        {variantDrafts.map((row,index)=><div className="menu-custom-row" key={row.id??index}><label>Size<input required value={row.name} onChange={event=>setVariantDrafts(old=>old.map((v,i)=>i===index?{...v,name:event.target.value}:v))}/></label><label>Extra price (₹)<input type="number" min="0" step="0.01" value={row.price} onChange={event=>setVariantDrafts(old=>old.map((v,i)=>i===index?{...v,price:event.target.value}:v))}/></label><button type="button" onClick={()=>setVariantDrafts(old=>old.filter((_,i)=>i!==index))} aria-label="Remove size"><X size={15}/></button></div>)}
        <button type="button" className="menu-secondary" onClick={()=>setVariantDrafts(old=>[...old,{name:"",price:"0"}])}><Plus size={14}/> Add size</button>
        <div className="menu-custom-divider"/><h3>Existing customization groups</h3>
        <div className="menu-custom-group-tabs">{customGroups.map(group=><div className="menu-custom-group-tab" key={group.id}><button type="button" className={selectedGroupId===group.id?"active":""} onClick={()=>void loadAddonGroup(group)}>{group.name}</button><button type="button" onClick={()=>void deleteAddonGroup(group)} disabled={customSaving} aria-label={"Delete "+group.name}><X size={13}/></button></div>)}<button type="button" className="menu-secondary" onClick={()=>resetAddonEditor(null)}><Plus size={13}/> New group</button></div>
        <label>Group name<input required value={addonGroupName} onChange={event=>setAddonGroupName(event.target.value)}/></label>
        <div className="menu-form-grid"><label>Selection<select value={addonKind} onChange={event=>setAddonKind(event.target.value as "single"|"multiple")}><option value="single">Single choice</option><option value="multiple">Multiple choices</option></select></label><label className="menu-check-label"><input type="checkbox" checked={addonRequired} onChange={event=>setAddonRequired(event.target.checked)}/> Required</label><label className="menu-check-label"><input type="checkbox" checked={addonAllowQuantity} onChange={event=>setAddonAllowQuantity(event.target.checked)}/> Allow quantities</label></div>
        {addonOptions.map((row,index)=><div className="menu-custom-row" key={row.id??index}><label>Option<input value={row.name} onChange={event=>setAddonOptions(old=>old.map((v,i)=>i===index?{...v,name:event.target.value}:v))}/></label><label>Extra price (₹)<input type="number" min="0" step="0.01" value={row.price} onChange={event=>setAddonOptions(old=>old.map((v,i)=>i===index?{...v,price:event.target.value}:v))}/></label><button type="button" onClick={()=>setAddonOptions(old=>old.filter((_,i)=>i!==index))} aria-label="Remove option"><X size={15}/></button><label className="menu-check-label"><input type="checkbox" checked={row.available} onChange={event=>setAddonOptions(old=>old.map((v,i)=>i===index?{...v,available:event.target.checked}:v))}/> Available</label><label className="menu-check-label"><input type="checkbox" checked={row.is_default} onChange={event=>setAddonOptions(old=>old.map((v,i)=>i===index?{...v,is_default:event.target.checked}:v))}/> Default</label></div>)}
        <button type="button" className="menu-secondary" onClick={()=>setAddonOptions(old=>[...old,{name:"",price:"0",available:true,is_default:false}])}><Plus size={14}/> Add option</button>
        {notice&&<div className="menu-notice">{notice}</div>}<button className="menu-primary menu-form-submit" disabled={customSaving}>{customSaving?"Saving…":"Save group & sizes"} <Check size={16}/></button>
      </form></section></div>}
    {recipeItem && <div className="menu-modal-backdrop" onClick={() => setRecipeItem(null)}><section className="menu-modal menu-recipe-modal" onClick={event => event.stopPropagation()}>
      <button className="menu-modal-close" onClick={() => setRecipeItem(null)} aria-label="Close"><X size={18}/></button>
      <div className="menu-modal-eyebrow">FOOD COST / INGREDIENT CONTROL</div>
      <h2>Recipe · {recipeItem.name}</h2>
      <p>Add the quantity of each stock item used to prepare one serving. Quantities use the units configured in Inventory.</p>
      {stockItems.length === 0 ? <div className="menu-notice">Add active ingredients in Inventory before creating a recipe.</div> : <form onSubmit={saveRecipe}>
        <div className="menu-recipe-rows">{recipeDraft.map((row,index)=><div className="menu-recipe-row" key={index}>
          <select required value={row.inventory_item_id} onChange={event => setRecipeDraft(old => old.map((value,i) => i===index ? {...value,inventory_item_id:event.target.value} : value))}>
            <option value="">Select stock item</option>{stockItems.map(stock => <option key={stock.id} value={stock.id}>{stock.name} ({stock.unit})</option>)}
          </select>
          <input required type="number" min="0.0001" max="1000000" step="0.0001" placeholder="Qty / serving" value={row.quantity_per_item} onChange={event => setRecipeDraft(old => old.map((value,i) => i===index ? {...value,quantity_per_item:event.target.value} : value))}/>
          <button type="button" className="menu-recipe-remove" onClick={() => setRecipeDraft(old => old.filter((_,i)=>i!==index))} aria-label="Remove ingredient"><X size={15}/></button>
        </div>)}</div>
        <button type="button" className="menu-secondary menu-recipe-add" onClick={() => setRecipeDraft(old => [...old,{inventory_item_id:"",quantity_per_item:""}])}><Plus size={14}/> Add ingredient</button>
        <div className="menu-recipe-cost"><span>Estimated ingredient cost / serving</span><strong>{inr(recipeDraft.reduce((sum,row)=>sum+(stockItems.find(stock=>stock.id===row.inventory_item_id)?.cost_per_unit_paise||0)*Math.max(0,Number(row.quantity_per_item)||0),0))}</strong></div>
        {notice && <div className="menu-notice">{notice}</div>}
        <button className="menu-primary menu-form-submit" disabled={recipeSaving}>{recipeSaving ? "Saving recipe…" : "Save recipe"} <Check size={16}/></button>
      </form>}
      {stockItems.length===0 && <button className="menu-primary menu-form-submit" onClick={()=>setRecipeItem(null)}>Close</button>}
    </section></div>}
    {modal && <div className="menu-modal-backdrop" onClick={() => { setModal(null); setEditingItem(null); }}><section className="menu-modal" onClick={event => event.stopPropagation()}>
      <button className="menu-modal-close" onClick={() => { setModal(null); setEditingItem(null); }} aria-label="Close"><X size={18}/></button>
      <div className="menu-modal-eyebrow">{modal === "category" ? "ORGANISE YOUR MENU" : editingItem ? "UPDATE YOUR MENU" : "ADD TO YOUR MENU"}</div>
      <h2>{modal === "category" ? "Create a category" : editingItem ? "Edit menu item" : "Create a menu item"}</h2>
      <p>{modal === "category" ? "Group related dishes so guests can browse easily." : "Keep the guest-facing description, price and prep time up to date."}</p>
      <form onSubmit={modal === "category" ? createCategory : createItem}>
        {modal !== "category" ? <>
          <label>Item name<input required maxLength={100} value={itemName} onChange={event => setItemName(event.target.value)} placeholder="e.g. Paneer Tikka"/></label>
          <label>Description<textarea maxLength={500} value={itemDescription} onChange={event => setItemDescription(event.target.value)} placeholder="A short description of the dish"/></label>
          <label>Dish image URL (HTTPS)<input type="url" maxLength={2048} value={itemImageUrl} onChange={event => setItemImageUrl(event.target.value)} placeholder="https://example.com/dish-photo.jpg"/><small>Use a direct HTTPS image link. Leave blank to use the menu placeholder.</small></label>
          <label>Or upload a dish image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => setItemImageFile(event.target.files?.[0] ?? null)}/><small>JPG, PNG, WEBP or AVIF · maximum 5 MB. Uploaded to your restaurant menu image storage.</small></label>
          {itemImageFile && <div className="menu-image-preview"><img src={URL.createObjectURL(itemImageFile)} alt="Selected dish preview"/><span>{itemImageFile.name}</span></div>}
          {itemImageUrl.trim().startsWith("https://") && <div className="menu-image-preview"><img src={itemImageUrl.trim()} alt="Dish preview" onError={event => { event.currentTarget.style.visibility = "hidden"; }}/><span>Image preview</span></div>}
          <div className="menu-form-grid"><label>Price (₹)<input required type="number" min="0" step="0.01" value={itemPrice} onChange={event => setItemPrice(event.target.value)} placeholder="249"/></label><label>Category<select required value={itemCategory} onChange={event => setItemCategory(event.target.value)}><option value="">Choose category</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Prep time (minutes)<input required type="number" min="0" max="1440" step="1" value={prepMinutes} onChange={event => setPrepMinutes(event.target.value)}/></label></div>
          <div className="menu-form-grid menu-tag-fields"><label>Food preference<select value={foodPreference} onChange={event => setFoodPreference(event.target.value)}>{foodPreferences.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label>Spice level<select value={spiceLevel} onChange={event => setSpiceLevel(event.target.value)}>{spiceLevels.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label></div>
          <label>Custom tags<input value={customTagsText} onChange={event => setCustomTagsText(event.target.value)} list="menu-custom-tag-suggestions" maxLength={220} placeholder="e.g. Chef special, Family favourite"/><datalist id="menu-custom-tag-suggestions">{customTagSuggestions.map(tag => <option key={tag} value={tag}/>)}</datalist><small>Separate tags with commas. Up to 8 tags per dish; reuse your restaurant’s existing tags from suggestions.</small></label>
        </> : <label>Category name<input required maxLength={80} value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="e.g. Starters"/></label>}
        {notice && <div className="menu-notice">{notice}</div>}
        <button className="menu-primary menu-form-submit" disabled={saving || imageUploading}>{saving || imageUploading ? "Saving…" : modal === "category" ? "Create category" : editingItem ? "Save changes" : "Save menu item"} <Check size={16}/></button>
      </form>
    </section></div>}
  <PortalMobileNav />
  </main>;
}
\n.menu-preset-row{display:flex;gap:8px;overflow-x:auto;padding:2px 1px 8px;scrollbar-width:thin}.menu-preset-chip{display:inline-flex;align-items:center;gap:7px;flex:0 0 auto;padding:9px 12px;border:1px solid #ead9df;border-radius:999px;background:linear-gradient(135deg,#fff8f6,#f8edf0);color:#71324a;font-size:11px;font-weight:800;transition:transform .2s ease,box-shadow .2s ease,border-color .2s ease}.menu-preset-chip span{color:#b66a83}.menu-preset-chip:hover{transform:translateY(-2px);border-color:#c98da0;box-shadow:0 8px 18px #6c2b4017}.menu-preset-hint{margin:-2px 0 12px;color:#9a838d;font-size:10px;line-height:1.5}.menu-custom-row,.menu-custom-group-tab,.menu-preset-chip{animation:menuPresetIn .24s ease both}@keyframes menuPresetIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.menu-preset-chip,.menu-custom-row,.menu-custom-group-tab{animation:none;transition:none}}