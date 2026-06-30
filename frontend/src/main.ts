import Chart from 'chart.js/auto';
import { NetworkApp } from './networks';
import { API_BASE } from './config';

interface Constraint {
    id: string;
    a1: number;
    a2: number;
    op: 'min' | 'max' | 'equal';
    b: number;
}

interface ProblemState {
    optimize: 'max' | 'min';
    c1: number;
    c2: number;
    constraints: Constraint[];
}

class OptimizerApp {
    private state: ProblemState = {
        optimize: 'max',
        c1: 0,
        c2: 0,
        constraints: []
    };
    private chart: Chart | null = null;
    private constraintIdCounter = 0;

    constructor() {
        this.initEventListeners();
        this.initChart();
        this.initNavigation();
        // Add a couple of empty constraints by default
        this.addConstraint(1, 0, 'max', 0);
        this.addConstraint(0, 1, 'max', 0);
    }

    private initNavigation() {
        const navLp = document.getElementById('nav-lp');
        const navNetworks = document.getElementById('nav-networks');
        const navInventory = document.getElementById('nav-inventory');
        
        const moduleLp = document.getElementById('module-lp');
        const moduleNetworks = document.getElementById('module-networks');
        const moduleTitle = document.getElementById('module-title');

        const setActive = (activeNav: HTMLElement, activeModule: HTMLElement, title: string) => {
            // Reset nav
            [navLp, navNetworks, navInventory].forEach(n => n?.classList.remove('active'));
            activeNav.classList.add('active');
            
            // Reset modules
            [moduleLp, moduleNetworks].forEach(m => m?.classList.add('hidden'));
            activeModule.classList.remove('hidden');

            if (moduleTitle) moduleTitle.innerHTML = title;
        };

        navLp?.addEventListener('click', (e) => {
            e.preventDefault();
            if(moduleLp) setActive(navLp, moduleLp, 'Módulo de Programación Lineal <span class="badge">Modelo Genérico 2D</span>');
        });

        navNetworks?.addEventListener('click', (e) => {
            e.preventDefault();
            if(moduleNetworks) {
                setActive(navNetworks, moduleNetworks, 'Módulo de Redes <span class="badge">Grafos y Algoritmos</span>');
                // Let the browser paint, then render the network
                setTimeout(() => {
                    if (window.networkApp) window.networkApp.render();
                }, 50);
            }
        });
    }

    private initEventListeners() {
        const toggleBtn = document.getElementById('toggle-sidebar');
        const sidebar = document.getElementById('sidebar');
        if (toggleBtn && sidebar) {
            toggleBtn.addEventListener('click', () => {
                sidebar.classList.toggle('collapsed');
                if (this.chart) {
                    setTimeout(() => this.chart?.resize(), 300);
                }
            });
        }

        document.getElementById('btn-add-constraint')?.addEventListener('click', () => {
            this.addConstraint(0, 0, 'max', 0);
        });

        document.getElementById('btn-solve')?.addEventListener('click', () => {
            this.readStateFromUI();
            this.calculateOptimization();
        });

        // AI Mock
        const aiBtn = document.getElementById('btn-ai');
        const aiPrompt = document.getElementById('ai-prompt') as HTMLTextAreaElement;
        const aiSkeleton = document.getElementById('ai-skeleton');

        if (aiBtn && aiPrompt && aiSkeleton) {
            aiBtn.addEventListener('click', async () => {
                const prompt = aiPrompt.value.trim();
                if (!prompt) return;
                aiSkeleton.classList.remove('hidden');
                aiBtn.setAttribute('disabled', 'true');
                
                try {
                    const response = await fetch(`${API_BASE}/api/generate-model`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ prompt })
                    });
                    const json = await response.json();
                    
                    if (json.success && json.data) {
                        this.applyModelFromAI(json.data);
                        this.calculateOptimization();
                        aiPrompt.value = '';
                    } else {
                        alert("Error al procesar el texto con la IA.");
                    }
                } catch (e) {
                    console.error(e);
                    alert("Error de conexión con el backend de IA.");
                } finally {
                    aiSkeleton.classList.add('hidden');
                    aiBtn.removeAttribute('disabled');
                }
            });
        }
    }

    private applyModelFromAI(data: any) {
        // Update state
        this.state.optimize = data.optimize === 'min' ? 'min' : 'max';
        this.state.c1 = data.c1 || 0;
        this.state.c2 = data.c2 || 0;
        this.state.constraints = [];
        this.constraintIdCounter = 0;
        
        // Clean container
        const container = document.getElementById('constraints-container');
        if (container) container.innerHTML = '';
        
        if (data.constraints && Array.isArray(data.constraints)) {
            data.constraints.forEach((c: any) => {
                this.addConstraint(c.a1 || 0, c.a2 || 0, c.op || 'max', c.b || 0);
            });
        }
        
        // Update UI inputs
        (document.getElementById('opt-type') as HTMLSelectElement).value = this.state.optimize;
        (document.getElementById('obj-c1') as HTMLInputElement).value = this.state.c1.toString();
        (document.getElementById('obj-c2') as HTMLInputElement).value = this.state.c2.toString();
    }

    private addConstraint(a1: number, a2: number, op: 'min' | 'max' | 'equal', b: number) {
        const id = `c_${this.constraintIdCounter++}`;
        this.state.constraints.push({ id, a1, a2, op, b });
        this.renderConstraints();
    }

    private removeConstraint(id: string) {
        this.state.constraints = this.state.constraints.filter(c => c.id !== id);
        this.renderConstraints();
    }

    private renderConstraints() {
        const container = document.getElementById('constraints-container');
        if (!container) return;
        
        container.innerHTML = '';
        this.state.constraints.forEach(c => {
            const row = document.createElement('div');
            row.className = 'constraint-row equation-row';
            
            row.innerHTML = `
                <input type="number" class="glass-input small c-a1" value="${c.a1}"> <span>X₁ +</span>
                <input type="number" class="glass-input small c-a2" value="${c.a2}"> <span>X₂</span>
                <select class="glass-select mini c-op">
                    <option value="max" ${c.op === 'max' ? 'selected' : ''}>≤</option>
                    <option value="min" ${c.op === 'min' ? 'selected' : ''}>≥</option>
                    <option value="equal" ${c.op === 'equal' ? 'selected' : ''}>=</option>
                </select>
                <input type="number" class="glass-input small c-b" value="${c.b}">
                <button class="btn-icon btn-remove" data-id="${c.id}">✖</button>
            `;
            container.appendChild(row);
        });

        // Add delete listeners
        container.querySelectorAll('.btn-remove').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).getAttribute('data-id');
                if (id) this.removeConstraint(id);
            });
        });
    }

    private readStateFromUI() {
        const optType = (document.getElementById('opt-type') as HTMLSelectElement).value as 'max' | 'min';
        const c1 = parseFloat((document.getElementById('obj-c1') as HTMLInputElement).value) || 0;
        const c2 = parseFloat((document.getElementById('obj-c2') as HTMLInputElement).value) || 0;

        this.state.optimize = optType;
        this.state.c1 = c1;
        this.state.c2 = c2;

        const container = document.getElementById('constraints-container');
        if (container) {
            const rows = container.querySelectorAll('.constraint-row');
            this.state.constraints = Array.from(rows).map((row, idx) => {
                const id = this.state.constraints[idx]?.id || `c_new_${idx}`;
                const a1 = parseFloat((row.querySelector('.c-a1') as HTMLInputElement).value) || 0;
                const a2 = parseFloat((row.querySelector('.c-a2') as HTMLInputElement).value) || 0;
                const op = (row.querySelector('.c-op') as HTMLSelectElement).value as 'min'|'max'|'equal';
                const b = parseFloat((row.querySelector('.c-b') as HTMLInputElement).value) || 0;
                return { id, a1, a2, op, b };
            });
        }
    }

    private async calculateOptimization() {
        try {
            const zEl = document.getElementById('opt-z');
            if(zEl) zEl.innerText = "Calculando...";

            const response = await fetch(`${API_BASE}/api/optimize`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(this.state)
            });

            if (!response.ok) throw new Error('Error de red o de servidor');

            const json = await response.json();
            
            if (json.success) {
                this.updateUI(json.data);
                this.updateChart(json.data);
            } else {
                if (zEl) zEl.innerText = 'Error matemático';
            }
        } catch (error) {
            console.error(error);
            const zEl = document.getElementById('opt-z');
            if (zEl) zEl.innerText = 'Error Backend';
        }
    }

    private updateUI(results: any) {
        const zEl = document.getElementById('opt-z');
        const x1El = document.getElementById('opt-x1');
        const x2El = document.getElementById('opt-x2');

        if (zEl && x1El && x2El) {
            if (results.feasible) {
                zEl.innerText = `${results.result.toFixed(2)}`;
                x1El.innerText = `${(results.x1 || 0).toFixed(2)}`;
                x2El.innerText = `${(results.x2 || 0).toFixed(2)}`;
            } else {
                zEl.innerText = 'Infactible / Ilimitada';
                x1El.innerText = '--';
                x2El.innerText = '--';
            }
        }
    }

    private initChart() {
        const ctx = document.getElementById('lpChart') as HTMLCanvasElement;
        if (!ctx) return;

        this.chart = new Chart(ctx, {
            type: 'line',
            data: { datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { type: 'linear', position: 'bottom', title: { display: true, text: 'Variable X₁', color: '#9ca3af'}, min: 0, max: 100 },
                    y: { title: { display: true, text: 'Variable X₂', color: '#9ca3af'}, min: 0, max: 100 }
                },
                plugins: { legend: { labels: { color: '#f3f4f6' } } }
            }
        });
    }

    private updateChart(results: any) {
        if (!this.chart) return;

        let maxX = 50;
        let maxY = 50;
        
        // Calcular máximos para ajustar ejes
        this.state.constraints.forEach(c => {
            if (c.a1 > 0) maxX = Math.max(maxX, c.b / c.a1);
            if (c.a2 > 0) maxY = Math.max(maxY, c.b / c.a2);
        });
        
        if (results.feasible) {
            maxX = Math.max(maxX, (results.x1 || 0) * 1.5);
            maxY = Math.max(maxY, (results.x2 || 0) * 1.5);
        }

        // Add padding
        maxX = Math.ceil(maxX * 1.2);
        maxY = Math.ceil(maxY * 1.2);

        this.chart.options.scales!.x!.max = maxX;
        this.chart.options.scales!.y!.max = maxY;

        const datasets: any[] = [];
        const colors = ['#38bdf8', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];

        this.state.constraints.forEach((c, idx) => {
            const data = [];
            const color = colors[idx % colors.length];
            
            // X2 = (b - a1*X1) / a2
            if (c.a2 === 0) {
                // Vertical line X1 = b / a1
                if (c.a1 !== 0) {
                    const xVal = c.b / c.a1;
                    data.push({x: xVal, y: 0}, {x: xVal, y: maxY});
                }
            } else {
                for (let x = 0; x <= maxX; x += (maxX/20)) {
                    data.push({x, y: (c.b - c.a1 * x) / c.a2});
                }
            }

            const symbol = c.op === 'max' ? '≤' : c.op === 'min' ? '≥' : '=';
            datasets.push({
                label: `R${idx+1}: ${c.a1}X₁ + ${c.a2}X₂ ${symbol} ${c.b}`,
                data: data,
                borderColor: color,
                borderWidth: 2,
                pointRadius: 0,
                fill: false,
                tension: 0
            });
        });

        if (results.feasible) {
            datasets.push({
                label: 'Solución Óptima',
                data: [{x: results.x1 || 0, y: results.x2 || 0}],
                backgroundColor: '#ef4444',
                borderColor: '#ef4444',
                pointRadius: 8,
                pointHoverRadius: 12,
                type: 'scatter'
            });
        }

        this.chart.data.datasets = datasets;
        this.chart.update();
    }
}

new OptimizerApp();

// Expose to window to avoid circular dependencies
declare global {
    interface Window { networkApp: NetworkApp; }
}
window.networkApp = new NetworkApp();