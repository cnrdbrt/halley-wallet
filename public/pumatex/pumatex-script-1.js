
    function dashboard() {
      return {
        section: 'dashboard', role: 'Administrador', dark: false,
        nav: [
          {id:'dashboard', label:'Dashboard', icon:'layout-dashboard'},
          {id:'wallets', label:'Billeteras', icon:'credit-card'},
          {id:'transactions', label:'Transacciones', icon:'arrow-left-right'},
          {id:'payins', label:'Payins', icon:'plus-circle'},
          {id:'users', label:'Usuarios', icon:'users'},
          {id:'audit', label:'Audit', icon:'clipboard-list'},
          {id:'webhooks', label:'Webhooks', icon:'webhook'},
          {id:'web3', label:'Web3 Wallets', icon:'wallet'},
          {id:'swap', label:'Swap ARS→USDT', icon:'repeat'}
        ],
        kpis: {}, wallets: [], transactions: [], txFilter: '', payins: [], users: [], audit: [], webhooks: [],
        showCreate: false, newCuit: '', newAmount: '',
        web3: { connected: false, address: '', chain: '', balance: '0', symbol: 'USDT', sendTo: '', sendAmount: '',
        
        showReceive: false,
        txHistory: [],
        loadHistory() {
          this.txHistory = [
            {hash: '0xabc', type: 'Recibido', amount: '120.5'},
            {hash: '0xdef', type: 'Enviado', amount: '45.0'}
          ];
        },
 txHash: '', internalWallets: ['TXyz...abc', 'TAbc...def'] },
        get currentTitle() { return this.nav.find(n=>n.id===this.section)?.label || ''; },
        get filteredTx() { return this.txFilter ? this.transactions.filter(t=>t.type===this.txFilter) : this.transactions; },
        formatARS(n) { return new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(n||0); },
        formatDate(iso) { return iso ? new Date(iso).toLocaleString('es-AR') : ''; },
        async init() {
          setTimeout(() => this.initCharts(), 300); 
          this.dark = localStorage.getItem('darkMode')==='true'; 
          if(this.dark) document.documentElement.classList.add('dark'); 
          await this.refresh(); 
          this.$nextTick(() => lucide.createIcons());
        },
        toggleDark() { this.dark=!this.dark; localStorage.setItem('darkMode',this.dark); document.documentElement.classList.toggle('dark',this.dark); this.$nextTick(() => lucide.createIcons()); },
        async refresh() {
          try {
            const [d,w,t,p,u,a,wh] = await Promise.all([
              fetch('/api/dashboard').then(r=>r.json()),
              fetch('/api/wallets').then(r=>r.json()),
              fetch('/api/transactions').then(r=>r.json()),
              fetch('/api/payins').then(r=>r.json()),
              fetch('/api/users').then(r=>r.json()),
              fetch('/api/audit').then(r=>r.json()),
              fetch('/api/webhooks').then(r=>r.json())
            ]);
            this.kpis = d.kpis||{}; this.wallets = w.wallets||[]; this.transactions = t.transactions||[];
            this.payins = p.payins||[]; this.users = u.users||[]; this.audit = a.audit||[]; this.webhooks = wh.webhooks||[];
            this.$nextTick(() => lucide.createIcons());
          } catch(e) { console.error(e); }
          const trendCtx = document.getElementById('trendChart');
          if (trendCtx) {
            if (this._trendChart) this._trendChart.destroy();
            const days = ['1','5','10','15','20','25','30'];
            const values = [12000, 28000, 45000, 62000, 78000, 91000, 105000];
            this._trendChart = new Chart(trendCtx, {
              type: 'line',
              data: {
                labels: days.map(d => 'Día ' + d),
                datasets: [{
                  label: 'Volumen ARS acumulado',
                  data: values,
                  borderColor: '#0066FF',
                  backgroundColor: 'rgba(0,102,255,0.1)',
                  fill: true,
                  tension: 0.4,
                  pointRadius: 3,
                  pointBackgroundColor: '#0066FF'
                }]
              },
              options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
            });
          }
        },
        async changeRole() { await fetch('/api/role',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:this.role})}); await this.refresh(); },
        async createPayin() {
          const res = await fetch('/api/payins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cuit:this.newCuit,amount_ars:parseFloat(this.newAmount)})});
          if(res.ok){ this.showCreate=false; this.newCuit=this.newAmount=''; await this.refresh(); } else alert(await res.text());
        },


        generateQR() {
          const canvas = document.getElementById('receiveQR');
          if (canvas && this.web3.address && window.QRCode) {
            QRCode.toCanvas(canvas, this.web3.address, { width: 160, margin: 1 }, () => {});
          }
        },
        async connectTron() {
          if (window.tronWeb && window.tronWeb.ready) {
            this.web3.connected = true;
            this.web3.address = window.tronWeb.defaultAddress.base58;
            this.web3.chain = 'TRON';
            this.web3.symbol = 'TRX';
            try {
              const bal = await window.tronWeb.trx.getBalance(this.web3.address);
              this.web3.balance = (bal / 1e6).toFixed(2);
            } catch(e) { this.web3.balance = '0'; }
            this.generateQR();
            this.$nextTick(() => lucide.createIcons());
          } else {
            alert('TronLink no detectado. Instalalo o usá MetaMask.');
          }
        },
        async connectWallet() {
          if (!window.ethereum) { alert('MetaMask no detectado'); return; }
          try {
            const provider = new ethers.BrowserProvider(window.ethereum);
            await provider.send('eth_requestAccounts', []);
            const signer = await provider.getSigner();
            const addr = await signer.getAddress();
            const network = await provider.getNetwork();
            const bal = await provider.getBalance(addr);
            this.web3.connected = true;
            this.web3.address = addr;
            this.web3.chain = network.name || 'Unknown';
            this.web3.balance = ethers.formatEther(bal);
            this.web3.symbol = 'ETH';
            this.$nextTick(() => lucide.createIcons());
          } catch(e) { alert('Error al conectar: ' + e.message); }
        },
        async sendFunds() {
          if (!this.web3.connected || !this.web3.sendTo || !this.web3.sendAmount) return alert('Completá los campos');
          try {
            const provider = new ethers.BrowserProvider(window.ethereum);
            const signer = await provider.getSigner();
            const tx = await signer.sendTransaction({ to: this.web3.sendTo, value: ethers.parseEther(this.web3.sendAmount) });
            this.web3.txHash = tx.hash;
            await tx.wait();
            alert('Enviado');
            await this.connectWallet();
          } catch(e) { alert('Error: ' + e.message); }
        },
        createInternalWallet() {
          const id = 'T' + Math.random().toString(36).substring(2, 15);
          this.web3.internalWallets.push(id);
        },
        async accredit(id) {
          if(!confirm('¿Acreditar?')) return;
          const res = await fetch('/api/payins/'+id+'/accredit',{method:'POST'});
          if(res.ok) await this.refresh(); else alert(await res.text());
        },

        initCharts() { this.renderCharts(); },
        renderCharts() {
          if (!window.Chart) return;
          const volCtx = document.getElementById('volumeChart');
          const thrCtx = document.getElementById('thresholdChart');
          if (volCtx && this.wallets.length) {
            if (this._volChart) this._volChart.destroy();
            this._volChart = new Chart(volCtx, {
              type: 'bar',
              data: {
                labels: this.wallets.map(w => w.name || w.id),
                datasets: [{
                  label: 'Volumen USD',
                  data: this.wallets.map(w => w.monthly_volume_usd || 0),
                  backgroundColor: 'rgba(0,102,255,0.7)',
                  borderRadius: 6
                }, {
                  label: 'Límite',
                  data: this.wallets.map(() => 2500),
                  backgroundColor: 'rgba(0,201,167,0.3)',
                  borderRadius: 6
                }]
              },
              options: { responsive: true, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true } } }
            });
          }
          if (thrCtx && this.wallets.length) {
            if (this._thrChart) this._thrChart.destroy();
            this._thrChart = new Chart(thrCtx, {
              type: 'bar',
              data: {
                labels: this.wallets.map(w => w.name || w.id),
                datasets: [{
                  label: 'Progreso %',
                  data: this.wallets.map(w => w.threshold_progress || 0),
                  backgroundColor: this.wallets.map(w => (w.threshold_progress||0) > 80 ? 'rgba(239,68,68,0.7)' : 'rgba(16,185,129,0.7)'),
                  borderRadius: 6
                }]
              },
              options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, max: 100 } } }
            });
          }
        },
      }
    }
    document.addEventListener('alpine:init', () => lucide.createIcons());
  