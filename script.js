const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzI8pPn32lA9po9Q0B95Yg2HtCZHSJpRUpVKvMG-COJnv4iw6Usp_1J_2W9UQaeAPdx/exec?action=read";

let mainChart;
let gauges = {};
let statsCharts = {};

// 1. RUNNING CLOCK
function startClock() {
    setInterval(() => {
        const now = new Date();
        document.getElementById('running-clock').innerText = now.toLocaleTimeString('id-ID', { hour12: false });
    }, 1000);
}

// 2. THEME TOGGLE
document.getElementById('theme-toggle').addEventListener('click', () => {
    const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    updateChartTheme();
});

function initGauges() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const accent = "#38bdf8";

    const settings = {
        width: 160, height: 160, minValue: 0, maxValue: 100,
        majorTicks: [], minorTicks: 0, strokeTicks: false,
        colorPlate: "transparent", borders: false,
        needle: false, // NO NEEDLE
        valueBox: false, // NO BOX
        barWidth: 10,
        colorBar: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)",
        colorBarProgress: accent,
        animationDuration: 1000, animationRule: "bounce"
    };

    gauges.temp = new RadialGauge({ ...settings, renderTo: 'gauge-temp', maxValue: 60 }).draw();
    gauges.hum = new RadialGauge({ ...settings, renderTo: 'gauge-hum' }).draw();
    gauges.level = new RadialGauge({ ...settings, renderTo: 'gauge-level' }).draw();
    gauges.volume = new RadialGauge({ ...settings, renderTo: 'gauge-volume', maxValue: 20 }).draw();
    gauges.debit = new RadialGauge({ ...settings, renderTo: 'gauge-debit', maxValue: 5 }).draw();
}

function initCharts() {
    const ctx = document.getElementById('mainChart').getContext('2d');
    mainChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                { label: 'Temp', borderColor: '#f59e0b', data: [], tension: 0.4, pointRadius: 0 },
                { label: 'Hum', borderColor: '#38bdf8', data: [], tension: 0.4, pointRadius: 0 },
                { label: 'Level', borderColor: '#22c55e', data: [], tension: 0.4, pointRadius: 0 },
                { label: 'Volume', borderColor: '#8b5cf6', data: [], tension: 0.4, pointRadius: 0, hidden: true },
                { label: 'Debit', borderColor: '#ec4899', data: [], tension: 0.4, pointRadius: 0, hidden: true }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { labels: { color: '#64748b', usePointStyle: true } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: '#64748b' } },
                y: { grid: { color: 'rgba(100,116,139,0.05)' }, ticks: { color: '#64748b' } }
            }
        }
    });

    const createMini = (id, color) => new Chart(document.getElementById(id).getContext('2d'), {
        type: 'bar',
        data: { labels: ['Min', 'Avg', 'Max'], datasets: [{ backgroundColor: color, data: [0, 0, 0], borderRadius: 4 }] },
        options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { display: false }, y: { grid: { display: false }, ticks: { font: { size: 9 }, color: '#64748b' } } }
        }
    });

    statsCharts.temp = createMini('stats-temp', '#f59e0b');
    statsCharts.hum = createMini('stats-hum', '#38bdf8');
    statsCharts.level = createMini('stats-level', '#22c55e');
    statsCharts.volume = createMini = createMini('stats-volume', '#8b5cf6');
    statsCharts.debit = createMini = createMini('stats-debit', '#ec4899');
}

async function updateData() {
    try {
        const res = await fetch(GOOGLE_SCRIPT_URL);
        const data = await res.json();
        if (!data.length) return;

        const latest = data[data.length - 1];
        const todayStr = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' }).replace(/\//g, '-');

        // 1. FILTER DATA HARI INI (Untuk Stats)
        const todayData = data.filter(d => d.date === todayStr || d.timestamp.includes(todayStr));
        const activeData = todayData.length > 0 ? todayData : data; // Fallback jika hari ini baru mulai

        // 2. RE-CALC DEBIT (m3/jam)
        // Rumus: |V2 - V1| / (waktu dalam jam)
        // Jika interval data adalah 15 detik (0.00416 jam)
        let debitVal = 0;
        if (data.length > 1) {
            const v2 = latest.volume;
            const v1 = data[data.length - 2].volume;
            const dt_jam = 15 / 3600;
            debitVal = Math.abs(v2 - v1) / dt_jam;
        }

        // 3. UPDATE UI
        const params = { temp: latest.temp, hum: latest.hum, level: latest.level, volume: latest.volume, debit: debitVal.toFixed(2) };
        Object.keys(params).forEach(p => {
            if (gauges[p]) gauges[p].value = params[p];
            document.getElementById(`val-${p}`).innerText = params[p];
            updateStats(p, activeData.map(d => d[p] || (p === 'debit' ? debitVal : 0)));
        });

        // 4. UPDATE MAIN CHART
        const labels = data.map(d => d.timestamp.split(' ')[1]);
        mainChart.data.labels = labels;
        mainChart.data.datasets[0].data = data.map(d => d.temp);
        mainChart.data.datasets[1].data = data.map(d => d.hum);
        mainChart.data.datasets[2].data = data.map(d => d.level);
        mainChart.data.datasets[3].data = data.map(d => d.volume);
        mainChart.data.datasets[4].data = data.map((d, i) => i === 0 ? 0 : Math.abs(d.volume - data[i - 1].volume) / (15 / 3600));
        mainChart.update('none');

        document.getElementById('last-update').innerText = `Sync: ${latest.timestamp.split(' ')[1]}`;
    } catch (e) { console.error(e); }
}

function updateStats(key, arr) {
    if (!statsCharts[key]) return;
    const filtered = arr.filter(v => !isNaN(v) && v !== null);
    const min = Math.min(...filtered);
    const max = Math.max(...filtered);
    const avg = filtered.reduce((a, b) => a + b, 0) / filtered.length;
    statsCharts[key].data.datasets[0].data = [min, avg, max];
    statsCharts[key].update();
}

function updateChartTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const color = isDark ? '#64748b' : '#94a3b8';
    mainChart.options.scales.x.ticks.color = color;
    mainChart.options.scales.y.ticks.color = color;
    mainChart.update();
}

document.addEventListener('DOMContentLoaded', () => {
    startClock();
    initGauges();
    initCharts();
    updateData();
    setInterval(updateData, 15000);
});
