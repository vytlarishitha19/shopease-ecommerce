"use strict";

// =====================================
// SHOPEASE FRONTEND CONFIGURATION
// =====================================

const API = "/api";
const CART_STORAGE_KEY = "shopease_cart";

let products = [];
let cart = [];
let currentUser = null;

let registerMode = false;
let editingProductId = null;
let productsLoaded = false;
let checkoutPending = false;

const $ = id => document.getElementById(id);

const categoryIcons = {
    Electronics: "🎧",
    Fashion: "👕",
    Accessories: "🎒",
    Home: "🏠",
    Sports: "⚽",
    Beauty: "✨",
    Books: "📚"
};

const categoryImages = {
    Electronics: "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798255422/download_2.jpg",
    Beauty: "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798255422/download_3.jpg",
    Home: "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798255343/download_4.jpg",
    Books: "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798255343/download_5.jpg",
    Sports: "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798257721/download_7.jpg",
    Fashion: "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798257707/download_8.jpg",
    Accessories: "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798257694/download_9.jpg"
};

const homepageHeroImage =
    "https://res.cloudinary.com/uyfnpfyt/image/upload/v1798258168/TiendaA1.shop.jpg";

const orderStages = [
    "Placed",
    "Processing",
    "Shipped",
    "Delivered"
];


// =====================================
// RESTORE SHOPPING CART
// =====================================

try {
    const saved = JSON.parse(
        localStorage.getItem(CART_STORAGE_KEY) || "[]"
    );

    if (Array.isArray(saved)) {
        cart = saved.filter(item =>
            Number.isSafeInteger(item.id) &&
            item.id > 0 &&
            Number.isInteger(item.quantity) &&
            item.quantity > 0 &&
            item.quantity <= 100
        );
    }
} catch {
    cart = [];
}


// =====================================
// GENERAL UTILITIES
// =====================================

function money(value) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR"
    }).format(Number(value) || 0);
}

function createElement(tag, text = "", className = "") {
    const element = document.createElement(tag);
    element.textContent = String(text);

    if (className) {
        element.className = className;
    }

    return element;
}

function button(text, className, callback) {
    const element = createElement(
        "button",
        text,
        className
    );

    element.type = "button";
    element.addEventListener("click", callback);

    return element;
}


// =====================================
// NOTIFICATIONS
// =====================================

let notificationTimer = null;

function notify(message, error = false) {
    const notification =
        document.getElementById("notification");

    if (!notification) {
        alert(message);
        return;
    }

    if (notificationTimer !== null) {
        clearTimeout(notificationTimer);
    }

    notification.textContent = message;

    notification.className = error
        ? "notice-error"
        : "notice-success";

    notification.hidden = false;

    notificationTimer = setTimeout(() => {
        notification.hidden = true;
        notificationTimer = null;
    }, 4000);
}


// =====================================
// API REQUEST HELPER
// =====================================

async function request(path, options = {}) {
    const isFormData =
        options.body instanceof FormData;

    const response = await fetch(API + path, {
        ...options,
        credentials: "include",

        headers: {
            ...(
                isFormData
                    ? {}
                    : { "Content-Type": "application/json" }
            ),
            ...options.headers
        }
    });

    const contentType =
        response.headers.get("content-type") || "";

    let data = {};

    if (contentType.includes("application/json")) {
        data = await response.json();
    }

    if (!response.ok) {
        throw new Error(
            data.message || `Request failed: ${response.status}`
        );
    }

    return data;
}


// =====================================
// PRODUCT IMAGE HELPERS
// =====================================

function getProductImageUrl(imageUrl) {
    if (
        typeof imageUrl !== "string" ||
        !imageUrl.trim()
    ) {
        return null;
    }

    try {
        const url = new URL(
            imageUrl.trim(),
            window.location.origin
        );

        if (
            url.protocol !== "https:" &&
            url.protocol !== "http:"
        ) {
            return null;
        }

        return url.href;
    } catch {
        return null;
    }
}

function getCategoryImageUrl(category) {
    const imageUrl = categoryImages[category];

    if (!imageUrl) {
        return null;
    }

    return getProductImageUrl(imageUrl);
}


// =====================================
// CREATE PRODUCT IMAGE
// =====================================

function createProductImage(product) {
    const imageArea = document.createElement("div");

    imageArea.className = "product-image";

    const imageUrl = getProductImageUrl(
        product.imageUrl
    );

    if (imageUrl) {
        const image = document.createElement("img");

        image.src = imageUrl;
        image.alt = product.name || "Product image";
        image.loading = "lazy";

        image.addEventListener("error", () => {
            image.remove();

            imageArea.textContent =
                categoryIcons[product.category] || "🛍️";
        });

        imageArea.appendChild(image);
    } else {
        imageArea.textContent =
            categoryIcons[product.category] || "🛍️";
    }

    return imageArea;
}


// =====================================
// PAGE NAVIGATION
// =====================================

function showSection(section) {
    const sections = [
        "home",
        "products",
        "cart",
        "account",
        "orders",
        "manageProducts",
        "wishlist",
        "contact",
        "faq"
    ];

    if (!sections.includes(section)) {
        return;
    }

    if (
        section === "manageProducts" &&
        currentUser?.role !== "admin"
    ) {
        notify("Administrator access required.", true);
        return;
    }

    sections.forEach(id => {
        const element = $(id);

        if (element) {
            element.hidden = id !== section;
        }
    });

    if (section === "cart") {
        renderCart();
    }

    if (section === "orders") {
        loadOrders();
    }

    if (section === "manageProducts") {
        renderManageProducts();
        loadAdminOrders();
    }

    if (section === "wishlist") {
        loadWishlist();
    }

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


// =====================================
// LOAD PRODUCTS
// =====================================

async function loadProducts() {
    try {
        const data = await request("/products");

        const loadedProducts = Array.isArray(data)
            ? data
            : data.products;

        if (!Array.isArray(loadedProducts)) {
            throw new Error("Invalid products response.");
        }

        products = loadedProducts;
        productsLoaded = true;

        const availableIds = new Set(
            products.map(product => product.id)
        );

        cart = cart.filter(item =>
            availableIds.has(item.id)
        );

        saveCart();

        populateCategories();
        renderCategories();
        renderHeroGallery();
        renderFeaturedProducts();
        renderProducts();
        renderCart();
        renderManageProducts();

    } catch (error) {
        productsLoaded = false;

        notify(
            "Unable to load products: " + error.message,
            true
        );
    }
}


// =====================================
// CATEGORY FILTER OPTIONS
// =====================================

function populateCategories() {
    const select = $("categoryFilter");

    const previousValue = select.value;

    select.replaceChildren(
        new Option("All Categories", "all")
    );

    const categories = [
        ...new Set(
            products
                .map(product => product.category)
                .filter(Boolean)
        )
    ];

    categories.sort();

    categories.forEach(category => {
        select.add(
            new Option(category, category)
        );
    });

    select.value = categories.includes(previousValue)
        ? previousValue
        : "all";
}


// =====================================
// HOMEPAGE CATEGORY CARDS
// =====================================

function renderCategories() {
    const categoryGrid = $("categoryGrid");

    categoryGrid.replaceChildren();

    const categories = [
        ...new Set(
            products
                .map(product => product.category)
                .filter(Boolean)
        )
    ].sort();

    if (categories.length === 0) {
        categoryGrid.appendChild(
            createElement(
                "p",
                "Categories will appear when products are added.",
                "muted"
            )
        );

        return;
    }

    categories.forEach(category => {
        const categoryProducts = products.filter(
            product => product.category === category
        );

        const card = document.createElement("button");

        card.type = "button";
        card.className = "category-card";

        const imageArea = document.createElement("div");

        imageArea.className = "category-image";

        const categoryImageUrl =
            getCategoryImageUrl(category);

        if (categoryImageUrl) {
            const image = document.createElement("img");

            image.src = categoryImageUrl;
            image.alt = category + " category";
            image.loading = "lazy";

            image.addEventListener("error", () => {
                image.remove();

                imageArea.textContent =
                    categoryIcons[category] || "🛍️";
            });

            imageArea.appendChild(image);
        } else {
            imageArea.textContent =
                categoryIcons[category] || "🛍️";
        }

        card.append(
            imageArea,
            createElement("h3", category),
            createElement(
                "p",
                `${categoryProducts.length} products`
            )
        );

        card.addEventListener("click", () => {
            $("categoryFilter").value = category;

            renderProducts();

            showSection("products");
        });

        categoryGrid.appendChild(card);
    });
}


// =====================================
// HOMEPAGE HERO IMAGE
// =====================================

function renderHeroGallery() {
    const container = $("heroProductImages");

    container.replaceChildren();

    const image = document.createElement("img");

    image.src = homepageHeroImage;
    image.alt = "ShopEase shopping collection";
    image.className = "hero-banner-image";
    image.loading = "eager";

    image.addEventListener("error", () => {
        container.replaceChildren();

        const placeholder = document.createElement("div");

        placeholder.className = "hero-gallery-placeholder";

        placeholder.append(
            createElement("span", "Discover"),
            createElement("strong", "Something Amazing")
        );

        container.appendChild(placeholder);
    });

    container.appendChild(image);
}


// =====================================
// CREATE PRODUCT CARD
// =====================================

function createProductCard(product) {
    const stock = Number(product.stock);

    const card = document.createElement("article");

    card.className = "product-card";

    const imageArea = createProductImage(product);

    if (stock <= 0) {
        imageArea.appendChild(
            createElement(
                "span",
                "OUT OF STOCK",
                "out-of-stock-badge"
            )
        );
    }

    const info = document.createElement("div");

    info.className = "product-info";

    info.append(
        createElement(
            "p",
            product.category || "General",
            "product-category"
        ),

        createElement("h3", product.name),

        createElement(
            "p",
            product.description || "Explore this product.",
            "product-description"
        ),

        createElement(
            "p",
            money(product.price),
            "product-price"
        ),

        createElement(
            "p",
            stock > 0
                ? `${stock} available`
                : "Currently Unavailable",
            stock > 0
                ? "stock"
                : "stock out-of-stock"
        )
    );

    const addButton = button(
        stock > 0 ? "Add to Cart" : "Out of Stock",
        "btn btn-primary btn-block",
        () => addToCart(product.id)
    );

    addButton.disabled = stock <= 0;

    info.appendChild(addButton);

    const detailButton = button(
        "View Details",
        "btn btn-outline btn-block feature-action",
        () => openProductDetails(product.id)
    );

    const wishlistButton = button(
        "♡ Save to Wishlist",
        "btn btn-outline btn-block feature-action",
        () => toggleWishlist(product.id)
    );

    info.append(detailButton, wishlistButton);

    card.append(imageArea, info);

    return card;
}


// =====================================
// FEATURED PRODUCTS
// =====================================

function renderFeaturedProducts() {
    const container = $("featuredProducts");

    container.replaceChildren();

    const featured = products
        .filter(product => Number(product.stock) > 0)
        .slice(0, 4);

    featured.forEach(product => {
        container.appendChild(
            createProductCard(product)
        );
    });
}


// =====================================
// PRODUCT SEARCH AND FILTERS
// =====================================

function renderProducts() {
    const search = $("searchInput")
        .value.toLowerCase().trim();

    const category = $("categoryFilter").value;

    const sort = $("sortFilter").value;

    const inStockOnly = $("inStockOnly").checked;

    let filtered = products.filter(product => {
        const searchText = `
            ${product.name || ""}
            ${product.description || ""}
            ${product.category || ""}
        `.toLowerCase();

        const matchesSearch =
            searchText.includes(search);

        const matchesCategory =
            category === "all" ||
            product.category === category;

        const matchesStock =
            !inStockOnly ||
            Number(product.stock) > 0;

        return (
            matchesSearch &&
            matchesCategory &&
            matchesStock
        );
    });

    filtered = [...filtered];

    if (sort === "price-low") {
        filtered.sort(
            (a, b) => Number(a.price) - Number(b.price)
        );
    }

    if (sort === "price-high") {
        filtered.sort(
            (a, b) => Number(b.price) - Number(a.price)
        );
    }

    if (sort === "name") {
        filtered.sort(
            (a, b) => a.name.localeCompare(b.name)
        );
    }

    const productGrid = $("productGrid");

    productGrid.replaceChildren();

    $("productEmpty").hidden =
        filtered.length > 0 || !productsLoaded;

    $("productResultCount").textContent =
        `${filtered.length} products found`;

    filtered.forEach(product => {
        productGrid.appendChild(
            createProductCard(product)
        );
    });
}


// =====================================
// SHOPPING CART STORAGE
// =====================================

function saveCart() {
    try {
        localStorage.setItem(
            CART_STORAGE_KEY,
            JSON.stringify(cart)
        );
    } catch {
        notify("Cart could not be saved.", true);
    }

    updateCartCount();
}

function updateCartCount() {
    $("cartCount").textContent = cart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );
}


// =====================================
// ADD TO CART
// =====================================

function addToCart(productId) {
    const product = products.find(
        item => item.id === productId
    );

    if (!product) {
        return;
    }

    const existing = cart.find(
        item => item.id === productId
    );

    const quantity = existing
        ? existing.quantity
        : 0;

    if (
        Number(product.stock) <= 0 ||
        quantity >= Number(product.stock) ||
        quantity >= 100
    ) {
        notify("Not enough stock available.", true);
        return;
    }

    if (existing) {
        existing.quantity++;
    } else {
        cart.push({
            id: productId,
            quantity: 1
        });
    }

    saveCart();
    renderCart();

    notify(`${product.name} added to cart.`);
}


// =====================================
// CHANGE CART QUANTITY
// =====================================

function changeQuantity(productId, amount) {
    const item = cart.find(
        entry => entry.id === productId
    );

    const product = products.find(
        entry => entry.id === productId
    );

    if (!item || !product) {
        return;
    }

    const nextQuantity =
        item.quantity + amount;

    if (nextQuantity <= 0) {
        cart = cart.filter(
            entry => entry.id !== productId
        );
    } else if (
        nextQuantity <= Number(product.stock) &&
        nextQuantity <= 100
    ) {
        item.quantity = nextQuantity;
    } else {
        notify("Not enough stock available.", true);
        return;
    }

    saveCart();
    renderCart();
}


// =====================================
// REMOVE FROM CART
// =====================================

function removeFromCart(productId) {
    cart = cart.filter(
        item => item.id !== productId
    );

    saveCart();
    renderCart();

    notify("Product removed from cart.");
}


// =====================================
// RENDER CART
// =====================================

function renderCart() {
    const container = $("cartItems");

    container.replaceChildren();

    let total = 0;
    let count = 0;
    let validStock = true;

    cart.forEach(item => {
        const product = products.find(
            entry => entry.id === item.id
        );

        if (!product) {
            validStock = false;
            return;
        }

        const stock = Number(product.stock);
        const price = Number(product.price);

        total += price * item.quantity;
        count += item.quantity;

        const row = document.createElement("div");

        row.className = "cart-item";

        const info = document.createElement("div");

        info.className = "cart-item-info";

        info.append(
            createElement("h3", product.name),

            createElement(
                "p",
                money(price),
                "cart-item-price"
            )
        );

        if (stock < item.quantity) {
            validStock = false;

            info.appendChild(
                createElement(
                    "p",
                    `Only ${stock} available. Reduce quantity or remove.`,
                    "stock out-of-stock"
                )
            );
        }

        const controls = document.createElement("div");

        controls.className = "quantity-controls";

        controls.append(
            button(
                "-",
                "btn btn-outline",
                () => changeQuantity(item.id, -1)
            ),

            createElement("span", item.quantity),

            button(
                "+",
                "btn btn-outline",
                () => changeQuantity(item.id, 1)
            ),

            button(
                "Remove",
                "btn btn-outline",
                () => removeFromCart(item.id)
            )
        );

        row.append(info, controls);

        container.appendChild(row);
    });

    $("cartEmpty").hidden =
        count > 0 || !productsLoaded;

    $("summaryCount").textContent = count;

    $("subtotal").textContent = money(total);

    $("cartTotal").textContent = money(total);

    $("checkoutBtn").disabled =
        count === 0 ||
        !validStock ||
        !productsLoaded ||
        checkoutPending;
}


// =====================================
// ACCOUNT UI
// =====================================

function updateAccountUI() {
    $("accountBtn").textContent =
        currentUser
            ? currentUser.name
            : "Login / Register";

    $("logoutBtn").hidden = !currentUser;

    $("manageProductsBtn").hidden =
        currentUser?.role !== "admin";
}


// =====================================
// CHECK SESSION
// =====================================

async function checkSession() {
    try {
        currentUser = await request("/auth/me");
    } catch {
        currentUser = null;
    }

    updateAccountUI();
}


// =====================================
// LOGIN / REGISTRATION MODE
// =====================================

function updateAuthMode() {
    $("nameGroup").hidden = !registerMode;

    $("authName").required = registerMode;

    $("authPassword").autocomplete =
        registerMode
            ? "new-password"
            : "current-password";

    $("authTitle").textContent =
        registerMode
            ? "Create an Account"
            : "Login to Your Account";

    $("authSubmitBtn").textContent =
        registerMode
            ? "Register"
            : "Login";

    $("switchAuthBtn").textContent =
        registerMode
            ? "Already have an account? Login"
            : "Don't have an account? Register";
}


// =====================================
// REGISTRATION / LOGIN
// =====================================

$("authForm").addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        const name = $("authName").value.trim();
        const email = $("authEmail").value.trim();
        const password = $("authPassword").value;

        const submit = $("authSubmitBtn");

        submit.disabled = true;

        try {
            const path = registerMode
                ? "/auth/register"
                : "/auth/login";

            const payload = registerMode
                ? { name, email, password }
                : { email, password };

            const result = await request(path, {
                method: "POST",
                body: JSON.stringify(payload)
            });

            if (registerMode) {
                registerMode = false;

                updateAuthMode();

                notify(
                    result.message ||
                    "Registration successful. Please login."
                );
            } else {
                await checkSession();

                if (currentUser) {
                    await loadWishlist();
                }

                if (!currentUser) {
                    throw new Error(
                        "Login session was not created."
                    );
                }

                notify("Login successful.");

                showSection("products");
            }

            $("authForm").reset();

        } catch (error) {
            notify(error.message, true);
        } finally {
            submit.disabled = false;
        }
    }
);

$("switchAuthBtn").addEventListener(
    "click",
    () => {
        registerMode = !registerMode;
        updateAuthMode();
    }
);


// =====================================
// LOGOUT
// =====================================

$("logoutBtn").addEventListener(
    "click",
    async () => {
        try {
            await request("/auth/logout", {
                method: "POST"
            });

            currentUser = null;
            wishlistProducts = [];

            renderWishlist();
            updateAccountUI();
            cancelProductEdit();

            notify("Logged out successfully.");

            showSection("home");

        } catch (error) {
            notify(error.message, true);
        }
    }
);


// =====================================
// CHECKOUT
// =====================================

$("checkoutBtn").addEventListener(
    "click",
    async () => {
        if (!currentUser) {
            notify(
                "Please login before placing an order.",
                true
            );

            showSection("account");
            return;
        }

        if (cart.length === 0 || checkoutPending) {
            return;
        }

        if (!confirm("Do you want to place this order?")) {
            return;
        }

        checkoutPending = true;

        renderCart();

        try {
            const result = await request("/orders", {
                method: "POST",

                body: JSON.stringify({
                    items: cart.map(item => ({
                        productId: item.id,
                        quantity: item.quantity
                    }))
                })
            });

            cart = [];

            saveCart();

            await loadProducts();

            notify(
                result.message ||
                "Order placed successfully!"
            );

            showSection("orders");

        } catch (error) {
            notify(error.message, true);

            await loadProducts();

        } finally {
            checkoutPending = false;
            renderCart();
        }
    }
);


// =====================================
// ORDER TRACKING
// =====================================

function createOrderTracker(status) {
    const tracker = document.createElement("div");

    tracker.className = "order-tracker";

    const normalizedStatus = String(
        status || "Placed"
    ).toLowerCase();

    if (
        normalizedStatus === "cancelled" ||
        normalizedStatus === "canceled"
    ) {
        tracker.appendChild(
            createElement(
                "p",
                "This order was cancelled.",
                "cancelled-status"
            )
        );

        return tracker;
    }

    const currentIndex = orderStages.findIndex(
        stage => stage.toLowerCase() === normalizedStatus
    );

    if (currentIndex === -1) {
        tracker.appendChild(
            createElement(
                "p",
                `Current status: ${status}`,
                "muted"
            )
        );

        return tracker;
    }

    const progress = document.createElement("div");

    progress.className = "tracking-progress";

    orderStages.forEach((stage, index) => {
        const step = document.createElement("div");

        step.className = "tracking-step";

        if (index < currentIndex) {
            step.classList.add("completed");
        }

        if (index === currentIndex) {
            step.classList.add("active");

            step.setAttribute("aria-current", "step");
        }

        step.append(
            createElement(
                "span",
                index < currentIndex ? "✓" : index + 1,
                "tracking-circle"
            ),

            createElement(
                "span",
                stage,
                "tracking-label"
            )
        );

        progress.appendChild(step);
    });

    tracker.appendChild(progress);

    tracker.appendChild(
        createElement(
            "p",
            "Tracking reflects the recorded order status. Courier tracking is not available in this demo.",
            "muted"
        )
    );

    return tracker;
}


// =====================================
// CUSTOMER ORDER HISTORY
// =====================================

async function loadOrders() {
    const container = $("ordersList");

    const empty = $("ordersEmpty");

    container.replaceChildren();

    empty.hidden = true;

    if (!currentUser) {
        container.appendChild(
            createElement(
                "p",
                "Please log in to view your orders.",
                "empty-state"
            )
        );

        return;
    }

    try {
        const data = await request("/orders");

        const orders = Array.isArray(data)
            ? data
            : data.orders;

        if (!Array.isArray(orders)) {
            throw new Error("Invalid orders response.");
        }

        empty.hidden = orders.length > 0;

        orders.forEach(order => {
            const card = document.createElement("div");

            card.className = "order-card";

            const date = new Date(order.createdAt);

            const dateText = Number.isNaN(date.getTime())
                ? "Date unavailable"
                : date.toLocaleString("en-IN");

            card.append(
                createElement(
                    "h3",
                    `Order #${order.id}`
                ),

                createElement(
                    "p",
                    `Date: ${dateText}`
                ),

                createElement(
                    "p",
                    `Total: ${money(order.total)}`
                ),

                createElement(
                    "span",
                    order.status || "Placed",
                    "order-status"
                )
            );

            if (Array.isArray(order.items)) {
                const list = document.createElement("ul");

                list.className = "order-items";

                order.items.forEach(item => {
                    const name =
                        item.product?.name ||
                        item.productName ||
                        "Product";

                    list.appendChild(
                        createElement(
                            "li",
                            `${name} × ${item.quantity}`
                        )
                    );
                });

                card.appendChild(list);
            }

            card.appendChild(
                createOrderTracker(order.status)
            );

            container.appendChild(card);
        });

    } catch (error) {
        notify(error.message, true);
    }
}


// =====================================
// ADMIN PRODUCT LIST
// =====================================

function renderManageProducts() {
    const container = $("manageProductsList");

    container.replaceChildren();

    if (currentUser?.role !== "admin") {
        return;
    }

    if (!products.length) {
        container.appendChild(
            createElement(
                "p",
                "No products available.",
                "empty-state"
            )
        );

        return;
    }

    products.forEach(product => {
        const row = document.createElement("div");

        row.className = "manage-product-item";

        const info = document.createElement("div");

        info.className = "manage-product-info";

        info.append(
            createElement("h3", product.name),

            createElement(
                "p",
                `Category: ${product.category}`
            ),

            createElement(
                "p",
                `Price: ${money(product.price)}`
            ),

            createElement(
                "p",
                `Stock: ${product.stock}`,
                Number(product.stock) > 0
                    ? "stock"
                    : "stock out-of-stock"
            )
        );

        const controls = document.createElement("div");

        controls.className = "manage-product-actions";

        controls.append(
            button(
                "Edit",
                "btn btn-outline",
                () => editProduct(product)
            ),

            button(
                "Delete",
                "btn btn-danger",
                () => deleteProduct(product)
            )
        );

        row.append(info, controls);

        container.appendChild(row);
    });
}


// =====================================
// EDIT PRODUCT
// =====================================

function editProduct(product) {
    if (currentUser?.role !== "admin") {
        return;
    }

    editingProductId = product.id;

    $("newProductName").value = product.name;

    $("newProductDescription").value =
        product.description || "";

    $("newProductCategory").value =
        product.category;

    $("newProductPrice").value =
        Number(product.price);

    $("newProductStock").value =
        Number(product.stock);

    $("newProductImage").value = "";

    $("productFormTitle").textContent =
        `Edit Product #${product.id}`;

    $("saveProductBtn").textContent =
        "Save Changes";

    $("cancelEditBtn").hidden = false;

    $("productForm").scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


// =====================================
// CANCEL PRODUCT EDIT
// =====================================

function cancelProductEdit() {
    editingProductId = null;

    $("productForm").reset();

    $("productFormTitle").textContent =
        "Add New Product";

    $("saveProductBtn").textContent =
        "Add Product";

    $("cancelEditBtn").hidden = true;
}

$("cancelEditBtn").addEventListener(
    "click",
    cancelProductEdit
);


// =====================================
// DELETE PRODUCT
// =====================================

async function deleteProduct(product) {
    if (currentUser?.role !== "admin") {
        return;
    }

    const confirmed = confirm(
        `Delete ${product.name}? Products already used in orders cannot be deleted.`
    );

    if (!confirmed) {
        return;
    }

    try {
        await request(
            `/products/${product.id}`,
            {
                method: "DELETE"
            }
        );

        if (editingProductId === product.id) {
            cancelProductEdit();
        }

        await loadProducts();

        notify("Product deleted successfully.");

    } catch (error) {
        notify(error.message, true);
    }
}


// =====================================
// ADD / UPDATE PRODUCT
// =====================================

$("productForm").addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        if (currentUser?.role !== "admin") {
            notify(
                "Administrator access required.",
                true
            );

            return;
        }

        const name =
            $("newProductName").value.trim();

        const description =
            $("newProductDescription").value.trim();

        const category =
            $("newProductCategory").value.trim();

        const price = Number(
            $("newProductPrice").value
        );

        const stock = Number(
            $("newProductStock").value
        );

        const image =
            $("newProductImage").files[0];

        if (
            name.length < 2 ||
            category.length < 2 ||
            !Number.isFinite(price) ||
            price < 0 ||
            Math.abs(
                price * 100 - Math.round(price * 100)
            ) > 0.000001 ||
            !Number.isInteger(stock) ||
            stock < 0 ||
            stock > 1000000
        ) {
            notify(
                "Please enter valid product information.",
                true
            );

            return;
        }

        if (image) {
            const allowedTypes = [
                "image/jpeg",
                "image/png",
                "image/webp"
            ];

            if (
                !allowedTypes.includes(image.type) ||
                image.size > 5 * 1024 * 1024
            ) {
                notify(
                    "Choose a JPEG, PNG or WebP image under 5 MB.",
                    true
                );

                return;
            }
        }

        const submit = $("saveProductBtn");

        submit.disabled = true;

        const isEditing =
            editingProductId !== null;

        let productId = editingProductId;

        try {
            const payload = {
                name,
                description,
                category,
                price,
                stock
            };

            const path = isEditing
                ? `/products/${editingProductId}`
                : "/products";

            const result = await request(path, {
                method: isEditing ? "PUT" : "POST",
                body: JSON.stringify(payload)
            });

            if (!isEditing) {
                productId =
                    result.product?.id ?? result.id;
            }

            if (image) {
                if (!Number.isSafeInteger(productId)) {
                    throw new Error(
                        "Product saved, but product ID was not returned."
                    );
                }

                const formData = new FormData();

                formData.append("image", image);

                try {
                    await request(
                        `/products/${productId}/image`,
                        {
                            method: "POST",
                            body: formData
                        }
                    );
                } catch (uploadError) {
                    throw new Error(
                        "Product details saved, but image upload failed: " +
                        uploadError.message
                    );
                }
            }

            cancelProductEdit();

            await loadProducts();

            notify(
                isEditing
                    ? "Product updated successfully!"
                    : "Product added successfully!"
            );

        } catch (error) {
            notify(error.message, true);

            await loadProducts();

        } finally {
            submit.disabled = false;
        }
    }
);


// =====================================
// ADMIN ORDER MANAGEMENT
// =====================================

async function loadAdminOrders() {
    if (currentUser?.role !== "admin") {
        return;
    }

    const container = $("adminOrdersList");

    container.replaceChildren();

    try {
        const orders = await request("/orders/admin/all");

        if (!Array.isArray(orders)) {
            throw new Error("Invalid admin orders response.");
        }

        if (orders.length === 0) {
            container.appendChild(
                createElement(
                    "p",
                    "No customer orders available.",
                    "empty-state"
                )
            );

            return;
        }

        orders.forEach(order => {
            const row = document.createElement("div");

            row.className = "admin-order-row";

            row.append(
                createElement(
                    "h3",
                    `Order #${order.id}`
                ),

                createElement(
                    "p",
                    `Customer: ${order.user?.name || "Customer"}`
                ),

                createElement(
                    "p",
                    `Total: ${money(order.total)}`
                ),

                createElement(
                    "p",
                    `Current Status: ${order.status}`
                )
            );

            const controls = document.createElement("div");

            controls.className = "admin-order-controls";

            const select = document.createElement("select");

            const statuses = [
                "Placed",
                "Processing",
                "Shipped",
                "Delivered",
                "Cancelled"
            ];

            statuses.forEach(status => {
                select.add(
                    new Option(status, status)
                );
            });

            select.value = order.status;

            const finalized = [
                "Delivered",
                "Cancelled"
            ].includes(order.status);

            select.disabled = finalized;

            const saveButton = button(
                "Update Status",
                "btn btn-primary",
                async () => {
                    saveButton.disabled = true;

                    try {
                        await request(
                            `/orders/${order.id}/status`,
                            {
                                method: "PATCH",
                                body: JSON.stringify({
                                    status: select.value
                                })
                            }
                        );

                        notify(
                            "Order status updated successfully."
                        );

                        await loadAdminOrders();

                    } catch (error) {
                        notify(error.message, true);

                    } finally {
                        saveButton.disabled = false;
                    }
                }
            );

            saveButton.disabled = finalized;

            controls.append(select, saveButton);

            row.appendChild(controls);

            container.appendChild(row);
        });

    } catch (error) {
        notify(error.message, true);
    }
}

$("refreshAdminOrdersBtn").addEventListener(
    "click",
    loadAdminOrders
);


// =====================================
// PRODUCT DETAILS, WISHLIST, REVIEWS
// AND CUSTOMER SUPPORT
// =====================================

let wishlistProducts = [];
let activeDetailProductId = null;

function safeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[char]));
}


// =====================================
// WISHLIST
// =====================================

async function toggleWishlist(productId) {
    if (!currentUser) {
        notify(
            "Please login to use your wishlist.",
            true
        );

        showSection("account");
        return;
    }

    const exists = wishlistProducts.some(
        item => item.id === productId
    );

    try {
        if (exists) {
            await request(
                `/wishlist/${productId}`,
                {
                    method: "DELETE"
                }
            );

            wishlistProducts = wishlistProducts.filter(
                item => item.id !== productId
            );

            notify("Removed from wishlist.");

        } else {
            await request(
                `/wishlist/${productId}`,
                {
                    method: "POST"
                }
            );

            await loadWishlist();

            notify("Added to wishlist.");
        }

        renderWishlist();

    } catch (error) {
        notify(error.message, true);
    }
}

async function loadWishlist() {
    if (!currentUser) {
        wishlistProducts = [];
        renderWishlist();
        return;
    }

    try {
        wishlistProducts = await request("/wishlist");
        renderWishlist();

    } catch (error) {
        if (
            !/login|authentication/i.test(error.message)
        ) {
            notify(error.message, true);
        }
    }
}

function renderWishlist() {
    const grid = $("wishlistGrid");

    if (!grid) {
        return;
    }

    grid.replaceChildren();

    wishlistProducts.forEach(product => {
        const card = createProductCard(product);

        const action = button(
            "Remove from Wishlist",
            "btn btn-outline btn-block",
            () => toggleWishlist(product.id)
        );

        card.querySelector(
            ".product-info"
        ).appendChild(action);

        grid.appendChild(card);
    });

    $("wishlistEmpty").hidden =
        wishlistProducts.length > 0;
}


// =====================================
// PRODUCT DETAILS
// =====================================

async function openProductDetails(productId) {
    const product = products.find(
        item => item.id === productId
    );

    if (!product) {
        return;
    }

    activeDetailProductId = productId;

    const content = $("detailProductContent");

    const imageUrl = getProductImageUrl(
        product.imageUrl
    );

    content.innerHTML = `
      <div class="detail-product">
        <div class="detail-image">
          ${
              imageUrl
                  ? `<img src="${safeText(imageUrl)}" alt="${safeText(product.name)}">`
                  : `<span>${safeText(categoryIcons[product.category] || "🛍️")}</span>`
          }
        </div>

        <div class="detail-info">
          <p class="product-category">
            ${safeText(product.category)}
          </p>

          <h2 id="detailProductName">
            ${safeText(product.name)}
          </h2>

          <p>
            ${safeText(product.description || "Explore this product.")}
          </p>

          <h3 class="product-price">
            ${money(product.price)}
          </h3>

          <p>
            ${
                Number(product.stock) > 0
                    ? `${Number(product.stock)} available`
                    : "Currently unavailable"
            }
          </p>

          <button
            id="detailAddCart"
            class="btn btn-primary"
            type="button"
            ${Number(product.stock) <= 0 ? "disabled" : ""}
          >
            Add to Cart
          </button>

          <button
            id="detailWishlist"
            class="btn btn-outline"
            type="button"
          >
            ♡ Save to Wishlist
          </button>
        </div>
      </div>

      <div class="detail-reviews">
        <h3>Customer Reviews</h3>

        <div id="productReviews">
          <p class="muted">Loading reviews...</p>
        </div>

        <form id="reviewForm" class="review-form">
          <h4>Write a review (verified purchasers only)</h4>

          <label for="reviewRating">Rating</label>

          <select id="reviewRating">
            <option value="5">5 - Excellent</option>
            <option value="4">4 - Very good</option>
            <option value="3">3 - Good</option>
            <option value="2">2 - Fair</option>
            <option value="1">1 - Poor</option>
          </select>

          <label for="reviewComment">Your review</label>

          <textarea
            id="reviewComment"
            maxlength="1000"
            rows="3"
            required
            placeholder="Share your experience..."
          ></textarea>

          <button
            class="btn btn-primary"
            type="submit"
          >
            Submit Review
          </button>
        </form>
      </div>
    `;

    $("productDetailModal").hidden = false;

    $("detailAddCart").addEventListener(
        "click",
        () => addToCart(productId)
    );

    $("detailWishlist").addEventListener(
        "click",
        () => toggleWishlist(productId)
    );

    $("reviewForm").addEventListener(
        "submit",
        submitReview
    );

    await loadProductReviews(productId);
}


// =====================================
// PRODUCT REVIEWS
// =====================================

async function loadProductReviews(productId) {
    const target = $("productReviews");

    try {
        const reviews = await request(
            `/reviews/${productId}`
        );

        target.replaceChildren();

        if (!reviews.length) {
            target.appendChild(
                createElement(
                    "p",
                    "No reviews yet for this product.",
                    "muted"
                )
            );

            return;
        }

        reviews.forEach(review => {
            const article = document.createElement("article");

            article.className = "review-item";

            article.append(
                createElement(
                    "strong",
                    `${review.customerName} · ${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}`
                ),

                createElement(
                    "p",
                    review.comment
                ),

                createElement(
                    "small",
                    new Date(
                        review.createdAt
                    ).toLocaleDateString("en-IN")
                )
            );

            target.appendChild(article);
        });

    } catch (error) {
        target.textContent = error.message;
    }
}

async function submitReview(event) {
    event.preventDefault();

    if (!currentUser) {
        notify(
            "Please login before submitting a review.",
            true
        );

        showSection("account");
        return;
    }

    try {
        await request(
            "/reviews",
            {
                method: "POST",

                body: JSON.stringify({
                    productId: activeDetailProductId,
                    rating: Number(
                        $("reviewRating").value
                    ),
                    comment: $("reviewComment").value.trim()
                })
            }
        );

        $("reviewComment").value = "";

        notify("Your review has been submitted.");

        await loadProductReviews(
            activeDetailProductId
        );

    } catch (error) {
        notify(error.message, true);
    }
}


// =====================================
// CONTACT US
// =====================================

async function submitContact(event) {
    event.preventDefault();

    const submit = $("contactForm").querySelector(
        "button[type=submit]"
    );

    submit.disabled = true;

    try {
        const result = await request(
            "/contact",
            {
                method: "POST",

                body: JSON.stringify({
                    name: $("contactName").value.trim(),
                    email: $("contactEmail").value.trim(),
                    subject: $("contactSubject").value.trim(),
                    message: $("contactMessage").value.trim()
                })
            }
        );

        notify(
            result.message ||
            "Message sent successfully."
        );

        $("contactForm").reset();

    } catch (error) {
        notify(error.message, true);

    } finally {
        submit.disabled = false;
    }
}


// =====================================
// NAVIGATION EVENTS
// =====================================

document.querySelectorAll("[data-section]")
    .forEach(link => {
        link.addEventListener("click", () => {
            showSection(link.dataset.section);
        });
    });

$("shopNowBtn").addEventListener(
    "click",
    () => showSection("products")
);

$("exploreCategoriesBtn").addEventListener(
    "click",
    () => {
        $("categoriesSection").scrollIntoView({
            behavior: "smooth"
        });
    }
);

$("cartBtn").addEventListener(
    "click",
    () => showSection("cart")
);

$("closeCartBtn").addEventListener(
    "click",
    () => showSection("products")
);

$("accountBtn").addEventListener(
    "click",
    () => showSection("account")
);

$("refreshProductsBtn").addEventListener(
    "click",
    loadProducts
);

$("refreshOrdersBtn").addEventListener(
    "click",
    loadOrders
);

$("refreshManageProductsBtn").addEventListener(
    "click",
    loadProducts
);

$("searchInput").addEventListener(
    "input",
    renderProducts
);

$("categoryFilter").addEventListener(
    "change",
    renderProducts
);

$("sortFilter").addEventListener(
    "change",
    renderProducts
);

$("inStockOnly").addEventListener(
    "change",
    renderProducts
);


// =====================================
// ENHANCEMENT EVENT LISTENERS
// =====================================

$("contactForm").addEventListener(
    "submit",
    submitContact
);

$("closeDetailBtn").addEventListener(
    "click",
    () => {
        $("productDetailModal").hidden = true;
    }
);

$("productDetailModal").addEventListener(
    "click",
    event => {
        if (event.target === $("productDetailModal")) {
            $("productDetailModal").hidden = true;
        }
    }
);

document.addEventListener(
    "keydown",
    event => {
        if (
            event.key === "Escape" &&
            $("productDetailModal") &&
            !$("productDetailModal").hidden
        ) {
            $("productDetailModal").hidden = true;
        }
    }
);


// =====================================
// INITIALIZE APPLICATION
// =====================================

async function initialize() {
    updateCartCount();

    updateAuthMode();

    updateAccountUI();

    showSection("home");

    await Promise.all([
        loadProducts(),
        checkSession()
    ]);

    if (currentUser) {
        await loadWishlist();
    }
}

initialize();