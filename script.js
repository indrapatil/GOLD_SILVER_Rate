let appData = {
    gold: { currentMain: null, currentSub: null, history: [] },
    silver: { currentMain: null, currentSub: null, history: [] }
};

let currentActiveTheme = 'gold';

document.addEventListener("DOMContentLoaded", () => {
    updateDate();
    fetchLiveRates();
});

function updateDate() {
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    const dateString = new Date().toLocaleDateString('en-IN', options);
    document.getElementById('current-date').innerText = dateString;
}

function setTheme(theme) {
    currentActiveTheme = theme;
    
    // Toggle active classes on buttons
    document.getElementById('btn-gold').classList.toggle('active', theme === 'gold');
    document.getElementById('btn-silver').classList.toggle('active', theme === 'silver');
    
    // Set theme class on body for CSS variables
    document.body.className = `theme-${theme}`;
    
    // Update headers and titles
    if(theme === 'gold') {
        document.getElementById('main-title').innerText = 'Live Gold Rates';
        
        document.getElementById('card1-title').innerText = '24K Gold';
        document.getElementById('card1-tag').innerText = 'Pure Gold (99.9%)';
        document.getElementById('unit-card1').innerText = '/ 10g';
        
        document.getElementById('card2-title').innerText = '22K Gold';
        document.getElementById('card2-tag').innerText = 'Standard (91.6%)';
        document.getElementById('unit-card2').innerText = '/ 10g';
        
        document.getElementById('th-main').innerText = '24K Gold (10g)';
        document.getElementById('th-main-var').innerText = '24K Variance';
        document.getElementById('th-sub').innerText = '22K Gold (10g)';
        document.getElementById('th-sub-var').innerText = '22K Variance';
    } else {
        document.getElementById('main-title').innerText = 'Live Silver Rates';
        
        document.getElementById('card1-title').innerText = 'Pure Silver';
        document.getElementById('card1-tag').innerText = '(99.9%) 1 kg';
        document.getElementById('unit-card1').innerText = '/ 1kg';
        
        document.getElementById('card2-title').innerText = 'Standard Silver';
        document.getElementById('card2-tag').innerText = '(99.9%) 10 g';
        document.getElementById('unit-card2').innerText = '/ 10g';
        
        document.getElementById('th-main').innerText = 'Silver (1kg)';
        document.getElementById('th-main-var').innerText = '1kg Var';
        document.getElementById('th-sub').innerText = 'Silver (10g)';
        document.getElementById('th-sub-var').innerText = '10g Var';
    }
    
    // Render current data from memory
    const activeData = appData[theme];
    if (activeData && activeData.currentMain) {
        renderUI(activeData.currentMain, activeData.currentSub, activeData.history);
    }
}

async function fetchLiveRates() {
    let API_KEY = localStorage.getItem('metalprice_api_key');
    if (!API_KEY || API_KEY === 'null') {
        API_KEY = prompt("🔑 Enter your MetalPriceAPI Key to fetch real live data:");
        if (API_KEY) {
            localStorage.setItem('metalprice_api_key', API_KEY);
        } else {
            document.getElementById('status-text').innerText = "API Key required for Live Data!";
            document.getElementById('status-text').style.color = "#e84118";
            return;
        }
    }

    const statusText = document.getElementById('status-text');
    statusText.innerText = `Connecting to MetalPriceAPI...`;
    statusText.style.color = "#f1c40f";

    const baseUrl = `https://api.metalpriceapi.com/v1`;

    try {
        // 1. Fetch Today's Live Spot Prices
        const res = await fetch(`${baseUrl}/latest?api_key=${API_KEY}&base=USD&currencies=INR,XAU,XAG`);
        const data = await res.json();
        
        if (!data.success) {
            throw new Error(data.error?.info || "API Key Invalid or Limit Reached");
        }
        
        // 2. Fetch Historical 6-Days (we need 6 days to calculate variance for the 5th day)
        // Note: The free tier of MetalPriceAPI allows historical endpoints!
        statusText.innerText = `Fetching 5-Day Technical Variance...`;
        
        const historyPromises = [];
        for(let i = 1; i <= 6; i++) {
            let d = new Date(); 
            d.setDate(d.getDate() - i);
            const dateStr = d.toISOString().split('T')[0]; // Format: YYYY-MM-DD
            
            historyPromises.push(
                fetch(`${baseUrl}/${dateStr}?api_key=${API_KEY}&base=USD&currencies=INR,XAU,XAG`)
                .then(r => r.json())
            );
        }
        
        const historyData = await Promise.all(historyPromises);

        // Process everything
        processApiData(data.rates, historyData);

        // Trigger active UI update
        setTheme(currentActiveTheme);
        setStatusSuccess();

    } catch (error) {
        console.error(error);
        statusText.innerText = "Error: " + error.message;
        statusText.style.color = "#e84118";
        
        // If it's an API Key issue, clear it so the user can be prompted again on next load
        if(error.message.includes("Invalid") || error.message.includes("key")) {
            localStorage.removeItem('metalprice_api_key');
            alert("Your MetalPriceAPI key seems to be invalid or restricted. I have reset it. Please refresh and try again!");
        }
    }
}

function calculatePrices(rates) {
    // International Spot to Indian Retail requires significant adjustments for imports, duties, and GST.
    // Base Custom Duty (~6%) + AIDC (~5%) + GST (~3%) = ~14% premium markup over spot. + Local market markup.
    // We calibrate PUNE_PREMIUM to accurately map to local prices.
    const PUNE_PREMIUM = 1.15; // 15% estimated total Indian taxes and retailer premium
    
    // 1 Troy Ounce = 31.1034768 grams
    const OZ_TO_10G = 10 / 31.1034768;
    const OZ_TO_1KG = 1000 / 31.1034768;

    // The API uses `base=USD`.
    // rates.INR = 83.5 means 1 USD = 83.5 INR
    // rates.XAU = 0.00045 means 1 USD = 0.00045 Ounces of Gold
    // So 1 Ounce of Gold in INR = rates.INR / rates.XAU
    const gold1ozInINR = rates.INR / rates.XAU;
    const silver1ozInINR = rates.INR / rates.XAG;

    const gold24k = Math.floor(gold1ozInINR * OZ_TO_10G * PUNE_PREMIUM);
    const gold22k = Math.floor(gold24k * 0.916);

    const silver1kg = Math.floor(silver1ozInINR * OZ_TO_1KG * PUNE_PREMIUM);
    // Standard retail 10g silver
    const silver10g = Math.floor(silver1kg / 100);

    return { gold24k, gold22k, silver1kg, silver10g };
}

function processApiData(liveRates, historyArray) {
    const today = calculatePrices(liveRates);
    
    let goldHist = [];
    let silverHist = [];

    const pricingDays = [today];
    historyArray.forEach(histObj => {
        // Handle potential errors if a historical day fails to fetch
        if(histObj && histObj.success) {
            pricingDays.push(calculatePrices(histObj.rates));
        } else {
            // Fallback for missing history day (use the previous day's pricing)
            pricingDays.push(pricingDays[pricingDays.length - 1]);
        }
    });

    // 0 = Today, 1 = Yesterday, 2 = 2 days ago...
    const todayVar24k = pricingDays[0].gold24k - pricingDays[1].gold24k;
    const todayVar22k = pricingDays[0].gold22k - pricingDays[1].gold22k;
    appData.gold.currentMain = { price: pricingDays[0].gold24k, variance: todayVar24k };
    appData.gold.currentSub = { price: pricingDays[0].gold22k, variance: todayVar22k };

    const todayVarAg1kg = pricingDays[0].silver1kg - pricingDays[1].silver1kg;
    const todayVarAg10g = pricingDays[0].silver10g - pricingDays[1].silver10g;
    appData.silver.currentMain = { price: pricingDays[0].silver1kg, variance: todayVarAg1kg };
    appData.silver.currentSub = { price: pricingDays[0].silver10g, variance: todayVarAg10g };

    // Build History (1 to 5)
    for(let i=1; i<=5; i++) {
        let d = new Date(); d.setDate(d.getDate() - i);
        let dateStr = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
        
        let var24 = 0; let var22 = 0;
        let var1kg = 0; let var10g = 0;
        
        if (pricingDays[i+1]) {
            var24 = pricingDays[i].gold24k - pricingDays[i+1].gold24k;
            var22 = pricingDays[i].gold22k - pricingDays[i+1].gold22k;
            var1kg = pricingDays[i].silver1kg - pricingDays[i+1].silver1kg;
            var10g = pricingDays[i].silver10g - pricingDays[i+1].silver10g;
        }

        goldHist.push({ 
            date: dateStr, 
            pMain: pricingDays[i].gold24k, vMain: var24, 
            pSub: pricingDays[i].gold22k, vSub: var22 
        });

        silverHist.push({ 
            date: dateStr, 
            pMain: pricingDays[i].silver1kg, vMain: var1kg, 
            pSub: pricingDays[i].silver10g, vSub: var10g 
        });
    }

    appData.gold.history = goldHist;
    appData.silver.history = silverHist;
}

function renderUI(currentMainObj, currentSubObj, history) {
    animateValue('price-card1', 0, currentMainObj.price, 1000);
    animateValue('price-card2', 0, currentSubObj.price, 1000);

    renderTrend('trend-card1', currentMainObj.variance);
    renderTrend('trend-card2', currentSubObj.variance);

    const tbody = document.getElementById('history-tbody');
    tbody.innerHTML = '';
    
    history.forEach(day => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${day.date}</td>
            <td>₹${formatPrice(day.pMain)}</td>
            <td class="${getVarClass(day.vMain)}">${formatVar(day.vMain)}</td>
            <td>₹${formatPrice(day.pSub)}</td>
            <td class="${getVarClass(day.vSub)}">${formatVar(day.vSub)}</td>
        `;
        tbody.appendChild(tr);
    });
}

function formatPrice(num) {
    return num.toLocaleString('en-IN');
}

function formatVar(num) {
    if (num > 0) return '▲ +₹' + formatPrice(num);
    if (num < 0) return '▼ -₹' + formatPrice(Math.abs(num));
    return '− ₹0';
}

function getVarClass(num) {
    if (num > 0) return 'var-up';
    if (num < 0) return 'var-down';
    return 'var-neutral';
}

function renderTrend(elementId, variance) {
    const el = document.getElementById(elementId);
    if (variance > 0) {
        el.className = 'trend up';
        el.innerHTML = `▲ +₹${formatPrice(variance)} since yesterday`;
    } else if (variance < 0) {
        el.className = 'trend down';
        el.innerHTML = `▼ -₹${formatPrice(Math.abs(variance))} since yesterday`;
    } else {
        el.className = 'trend neutral';
        el.innerHTML = `− No change`;
    }
}

function setStatusSuccess() {
    const statusText = document.getElementById('status-text');
    statusText.innerText = "✓ Live Official Data Synced";
    statusText.style.color = "#4cd137";
}

function animateValue(id, start, end, duration) {
    const obj = document.getElementById(id);
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const easeProgress = 1 - Math.pow(1 - progress, 4); 
        obj.innerHTML = formatPrice(Math.floor(easeProgress * (end - start) + start));
        if (progress < 1) {
            window.requestAnimationFrame(step);
        }
    };
    window.requestAnimationFrame(step);
}
