// Configuration
const TOTAL_FRAMES = 600;
const CANVAS_WIDTH = 3840;  // 4K Native Width
const CANVAS_HEIGHT = 2160; // 4K Native Height

// Sliding Window Cache configuration
const CACHE_WINDOW_BEFORE = 15;
const CACHE_WINDOW_AFTER = 30;

// Paths
const getFramePath = (index) => {
    const padded = String(index).padStart(4, '0');
    return `pizza_frames/mnt/data/pizza_frames_4k60/frame_${padded}.jpg`;
};

// DOM Elements
const container = document.getElementById('animation-container');
const canvas = document.getElementById('animation-canvas');
const ctx = canvas.getContext('2d');
const loader = document.getElementById('loader');
const loaderStatus = document.getElementById('loader-status');
const progressBar = document.getElementById('progress-bar');
const hudFrame = document.getElementById('hud-frame');
const hudPercent = document.getElementById('hud-percent');

// Initialize Canvas resolution (Native 4K)
canvas.width = CANVAS_WIDTH;
canvas.height = CANVAS_HEIGHT;

// State
let currentFrameIndex = 1;
let loadedInitialCount = 0;
const initialPreloadCount = 20;
const cache = new Map(); // stores frameIndex -> HTMLImageElement
let activeLoads = new Set(); // tracks frames currently downloading

// Sections/HUD texts activation configuration
const sections = [];

// Helper to draw an image keeping cover aspect ratio
function drawImageToCanvas(img) {
    if (!img || !img.complete) return;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.drawImage(img, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
}

// Request and load a specific frame
function loadFrame(index) {
    if (cache.has(index)) {
        return Promise.resolve(cache.get(index));
    }
    if (activeLoads.has(index)) {
        return new Promise((resolve) => {
            const check = () => {
                if (cache.has(index)) resolve(cache.get(index));
                else setTimeout(check, 30);
            };
            check();
        });
    }

    activeLoads.add(index);
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.src = getFramePath(index);
        img.onload = () => {
            cache.set(index, img);
            activeLoads.delete(index);
            resolve(img);
        };
        img.onerror = () => {
            activeLoads.delete(index);
            reject(new Error(`Failed to load frame ${index}`));
        };
    });
}

// Manage cache window and clean up memory
function manageCache(centerIndex) {
    const startKeep = Math.max(1, centerIndex - CACHE_WINDOW_BEFORE);
    const endKeep = Math.min(TOTAL_FRAMES, centerIndex + CACHE_WINDOW_AFTER);

    // Evict items out of window
    for (const key of cache.keys()) {
        if (key < startKeep || key > endKeep) {
            cache.delete(key);
        }
    }

    // Proactively load next few frames within the window
    for (let i = centerIndex; i <= endKeep; i++) {
        if (!cache.has(i) && !activeLoads.has(i)) {
            loadFrame(i).catch(() => {});
        }
    }
    // Proactively load previous few frames as well
    for (let i = centerIndex; i >= startKeep; i--) {
        if (!cache.has(i) && !activeLoads.has(i)) {
            loadFrame(i).catch(() => {});
        }
    }
}

// Draw the current frame or closest cached frame while loading
function updateCanvas(index) {
    if (cache.has(index)) {
        drawImageToCanvas(cache.get(index));
    } else {
        // Fallback: draw nearest cached frame to prevent white flashes
        let nearestIndex = -1;
        let minDiff = Infinity;
        for (const key of cache.keys()) {
            const diff = Math.abs(key - index);
            if (diff < minDiff) {
                minDiff = diff;
                nearestIndex = key;
            }
        }
        if (nearestIndex !== -1) {
            drawImageToCanvas(cache.get(nearestIndex));
        }

        // Trigger load for the target frame
        loadFrame(index).then((img) => {
            if (currentFrameIndex === index) {
                drawImageToCanvas(img);
            }
        }).catch(() => {});
    }
}

// Update DOM elements, progress indicators, info cards
function updateOverlay(scrollPercent, frameIndex) {
    // HUD status updates
    hudFrame.innerText = String(frameIndex).padStart(4, '0');
    hudPercent.innerText = `${Math.round(scrollPercent)}%`;
    progressBar.style.width = `${scrollPercent}%`;

    // Toggle active sections based on scroll percentages
    sections.forEach(sec => {
        const el = document.getElementById(sec.id);
        if (el) {
            if (scrollPercent >= sec.startPercent && scrollPercent <= sec.endPercent) {
                el.classList.add('opacity-100', 'translate-y-0', 'scale-100');
                el.classList.remove('opacity-0', 'scale-95');
            } else {
                el.classList.add('opacity-0', 'scale-95');
                el.classList.remove('opacity-100', 'translate-y-0', 'scale-100');
            }
        }
    });
}

// Main Scroll Handler
let ticking = false;
function onScroll() {
    if (!ticking) {
        window.requestAnimationFrame(() => {
            const containerTop = container.offsetTop;
            const containerHeight = container.offsetHeight;
            const viewportHeight = window.innerHeight;
            
            // Adjust scroll start to match top (0px since canvas is full-bleed top-0)
            const navOffset = 0;
            const startScroll = containerTop - navOffset;
            const scrollRange = containerHeight - (viewportHeight - navOffset);
            
            const currentScroll = window.scrollY - startScroll;
            let scrollPercent = 0;
            
            if (currentScroll < 0) {
                scrollPercent = 0;
            } else if (currentScroll > scrollRange) {
                scrollPercent = 100;
            } else {
                scrollPercent = (currentScroll / scrollRange) * 100;
            }

            // Map scroll percentage to frame index
            const rawFrame = Math.round((scrollPercent / 100) * (TOTAL_FRAMES - 1)) + 1;
            const targetFrame = Math.max(1, Math.min(TOTAL_FRAMES, rawFrame));

            if (targetFrame !== currentFrameIndex) {
                currentFrameIndex = targetFrame;
                updateCanvas(currentFrameIndex);
                manageCache(currentFrameIndex);
            }

            updateOverlay(scrollPercent, currentFrameIndex);
            ticking = false;
        });
        ticking = true;
    }
}

// Preload the initial frames so the animation is seamless right from launch
async function startApplication() {
    // Load first N frames
    const preloadPromises = [];
    for (let i = 1; i <= initialPreloadCount; i++) {
        preloadPromises.push(
            loadFrame(i).then(() => {
                loadedInitialCount++;
                const pct = Math.round((loadedInitialCount / initialPreloadCount) * 100);
                loaderStatus.innerText = `Preparing 4K Cinematic Experience (${pct}%)...`;
            })
        );
    }

    try {
        await Promise.all(preloadPromises);
        
        // Render first frame
        updateCanvas(1);
        
        // Hide loader with a clean transition
        loader.classList.add('opacity-0');
        setTimeout(() => loader.classList.add('hidden'), 700);
        
        // Register scroll listener
        window.addEventListener('scroll', onScroll, { passive: true });
        
        // Initial overlay setup
        updateOverlay(0, 1);

        // Preload upcoming frames in background
        manageCache(1);
    } catch (err) {
        console.error("Error preloading initial frames: ", err);
        loaderStatus.innerText = "Error loading frames. Please ensure local server is running.";
    }
}

// Canvas size alignment when window resizes
window.addEventListener('resize', () => {
    updateCanvas(currentFrameIndex);
});

// Launch App
startApplication();

// Interactive Elements Logic
const initInteractivity = () => {
    // Shopping Cart State
    let cart = [];
    
    // DOM Elements
    const cartBadge = document.getElementById('cart-badge');
    const openCartBtn = document.getElementById('open-cart-btn');
    const closeCartBtn = document.getElementById('close-cart-btn');
    const cartDrawer = document.getElementById('cart-drawer');
    const cartDrawerBackdrop = document.getElementById('cart-drawer-backdrop');
    const cartItemsList = document.getElementById('cart-items-list');
    const cartSubtotal = document.getElementById('cart-subtotal');
    const placeOrderBtn = document.getElementById('place-order-btn');
    
    // Toggle Cart Drawer functions
    const openCart = () => {
        cartDrawer.classList.remove('translate-x-full');
        cartDrawerBackdrop.classList.remove('opacity-0', 'invisible');
    };
    
    const closeCart = () => {
        cartDrawer.classList.add('translate-x-full');
        cartDrawerBackdrop.classList.add('opacity-0', 'invisible');
    };
    
    if (openCartBtn) openCartBtn.addEventListener('click', openCart);
    if (closeCartBtn) closeCartBtn.addEventListener('click', closeCart);
    if (cartDrawerBackdrop) cartDrawerBackdrop.addEventListener('click', closeCart);

    // Render Cart Items
    const renderCart = () => {
        // Calculate totals
        const totalItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);
        const subtotalVal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        
        // Update badge count
        if (totalItemsCount > 0) {
            cartBadge.innerText = totalItemsCount;
            cartBadge.classList.remove('opacity-0', 'scale-75');
            cartBadge.classList.add('opacity-100', 'scale-100');
        } else {
            cartBadge.classList.add('opacity-0', 'scale-75');
            cartBadge.classList.remove('opacity-100', 'scale-100');
        }
        
        // Update subtotal text
        cartSubtotal.innerText = `$${subtotalVal.toFixed(2)}`;
        
        // Enable/Disable Place Order button
        if (totalItemsCount > 0) {
            placeOrderBtn.removeAttribute('disabled');
        } else {
            placeOrderBtn.setAttribute('disabled', 'true');
        }
        
        // Render item list
        if (cart.length === 0) {
            cartItemsList.innerHTML = `
                <div id="empty-cart-message" class="text-center py-12">
                    <span class="material-symbols-outlined text-4xl text-on-surface-variant/40 mb-3">shopping_cart</span>
                    <p class="text-sm text-on-surface-variant">Your cart is empty.</p>
                    <p class="text-xs text-on-surface-variant/60 mt-1">Add a wood-fired slice to get started!</p>
                </div>
            `;
            return;
        }
        
        cartItemsList.innerHTML = cart.map((item, index) => `
            <div class="flex items-center justify-between bg-surface-container-low p-4 rounded-xl border border-surface-variant/50">
                <div class="flex items-center gap-3">
                    <img src="${item.image}" alt="${item.name}" class="w-12 h-12 object-cover rounded-lg border border-surface-variant" />
                    <div>
                        <h4 class="text-sm font-bold text-charcoal">${item.name}</h4>
                        <p class="text-xs text-on-surface-variant">$${item.price.toFixed(2)} each</p>
                    </div>
                </div>
                <div class="flex items-center gap-3">
                    <div class="flex items-center bg-surface-container rounded-lg border border-surface-variant">
                        <button class="dec-qty-btn px-2.5 py-1 text-xs font-bold text-on-surface-variant hover:text-charcoal" data-index="${index}">-</button>
                        <span class="text-xs font-semibold px-1 text-charcoal">${item.quantity}</span>
                        <button class="inc-qty-btn px-2.5 py-1 text-xs font-bold text-on-surface-variant hover:text-charcoal" data-index="${index}">+</button>
                    </div>
                    <span class="text-xs font-bold text-charcoal w-12 text-right">$${(item.price * item.quantity).toFixed(2)}</span>
                </div>
            </div>
        `).join('');
        
        // Add event listeners to quantities buttons inside cart
        document.querySelectorAll('.dec-qty-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(btn.dataset.index);
                if (cart[idx].quantity > 1) {
                    cart[idx].quantity--;
                } else {
                    cart.splice(idx, 1);
                }
                renderCart();
            });
        });
        
        document.querySelectorAll('.inc-qty-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(btn.dataset.index);
                cart[idx].quantity++;
                renderCart();
            });
        });
    };

    // Add to Cart Action
    const genericAddButtons = document.querySelectorAll('main button');
    genericAddButtons.forEach(btn => {
        if (btn.classList.contains('w-10') && btn.classList.contains('h-10')) {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                // Traverse up to find Card container details
                const card = btn.closest('.snap-start') || btn.closest('.group');
                if (!card) return;
                
                const name = card.querySelector('h3').innerText;
                const priceText = card.querySelector('span.font-semibold, span.font-bold').innerText;
                const price = parseFloat(priceText.replace('$', ''));
                const image = card.querySelector('img').src;
                
                // Add item to cart array
                const existingItem = cart.find(item => item.name === name);
                if (existingItem) {
                    existingItem.quantity++;
                } else {
                    cart.push({ name, price, image, quantity: 1 });
                }
                
                renderCart();
                
                // Animate Badge bounce
                cartBadge.classList.add('animate-bounce');
                setTimeout(() => cartBadge.classList.remove('animate-bounce'), 1000);

                // Add button confirmation check feedback
                const originalClass = btn.className;
                btn.className = "bg-secondary text-white w-10 h-10 rounded-full flex items-center justify-center transition-colors shadow-sm scale-95";
                btn.innerHTML = `<span class="material-symbols-outlined text-sm">check</span>`;
                
                setTimeout(() => {
                    btn.className = originalClass;
                    btn.innerHTML = `<span class="material-symbols-outlined">add</span>`;
                }, 1200);
            });
        }
    });

    // Place Order Button Simulation
    if (placeOrderBtn) {
        placeOrderBtn.addEventListener('click', () => {
            placeOrderBtn.setAttribute('disabled', 'true');
            placeOrderBtn.innerHTML = `
                <div class="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                Processing...
            `;
            
            setTimeout(() => {
                const trackingCode = `L-ART-${Math.floor(1000 + Math.random() * 9000)}`;
                alert(`🎉 Order Placed Successfully!\n\nYour pizza is being handcrafted. \nTracking Code: ${trackingCode}\nEstimated Delivery: 30 - 45 mins.\n\nThank you for ordering from L'Artigiano!`);
                
                // Clear cart state
                cart = [];
                renderCart();
                closeCart();
                
                // Reset button style
                placeOrderBtn.innerHTML = `
                    <span class="material-symbols-outlined text-sm">shopping_bag</span>
                    Place Order
                `;
            }, 2000);
        });
    }

    // Booking Experience Modal Actions
    const bookBtn = document.getElementById('book-btn');
    const closeBookingBtn = document.getElementById('close-booking-btn');
    const bookingModal = document.getElementById('booking-modal');
    const bookingModalBackdrop = document.getElementById('booking-modal-backdrop');
    const bookingForm = document.getElementById('booking-form');

    const openBooking = () => {
        bookingModal.classList.remove('opacity-0', 'invisible', 'scale-95');
        bookingModalBackdrop.classList.remove('opacity-0', 'invisible');
    };

    const closeBooking = () => {
        bookingModal.classList.add('opacity-0', 'invisible', 'scale-95');
        bookingModalBackdrop.classList.add('opacity-0', 'invisible');
    };

    if (bookBtn) bookBtn.addEventListener('click', (e) => { e.preventDefault(); openBooking(); });
    if (closeBookingBtn) closeBookingBtn.addEventListener('click', closeBooking);
    if (bookingModalBackdrop) bookingModalBackdrop.addEventListener('click', closeBooking);

    if (bookingForm) {
        bookingForm.addEventListener('submit', (e) => {
            e.preventDefault();
            
            const name = document.getElementById('booking-name').value;
            const contact = document.getElementById('booking-contact').value;
            const date = document.getElementById('booking-date').value;
            const time = document.getElementById('booking-time').value;
            
            // Format WhatsApp text message with nice emoji structure
            const message = `🍕 *L'Artigiano Experience Booking request* 🍕\n\n` +
                            `👤 *Name:* ${name}\n` +
                            `📞 *Contact:* ${contact}\n` +
                            `📅 *Date:* ${date}\n` +
                            `⏰ *Time:* ${time}\n\n` +
                            `Please confirm my reservation details. Thank you!`;
            
            // Default WhatsApp API dispatch link (Using dummy business number: 919999999999)
            const waUrl = `https://wa.me/919999999999?text=${encodeURIComponent(message)}`;
            
            // Open WhatsApp in new tab
            window.open(waUrl, '_blank');
            
            // Reset form and close modal
            bookingForm.reset();
            closeBooking();
        });
    }

    // Smooth navigation links scrolling
    const navLinks = document.querySelectorAll('nav a, header a');
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            const text = link.innerText.toLowerCase();
            if (text.includes('menu')) {
                e.preventDefault();
                const popularSection = document.querySelector('h2');
                if (popularSection) {
                    popularSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            } else if (text.includes('home')) {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        });
    });
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInteractivity);
} else {
    initInteractivity();
}
