# Dashboard Local

Relógio · Agenda · Clima · Câmbio  
Servidor Node.js com sync via WebSocket — acesse de qualquer dispositivo na rede.

---

## Estrutura de arquivos

```
dashboard/
├── config.js            ← ✏️  EDITE AQUI suas configurações
├── server.js            ← Servidor Node.js
├── package.json
├── dashboard.service    ← Serviço systemd (Linux tradicional)
└── public/
    └── index.html       ← Frontend
```

---

## Configuração

Antes de qualquer instalação, edite o `config.js`:

```js
weather: {
  latitude:  -23.5505,       // coordenadas da sua cidade
  longitude: -46.6333,
  city_name: 'São Paulo',
},

calendar: {
  ical_urls: [
    'https://calendar.google.com/calendar/ical/SEU_EMAIL/basic.ics',
  ],
},

server: {
  port: 3001,                // porta de acesso
},
```

### Como obter a URL iCal do Google Calendar

1. Acesse o Google Calendar no navegador
2. Clique em ⚙️ **Configurações**
3. No menu lateral, clique na sua agenda
4. Role até **"Endereço secreto no formato iCal"**
5. Copie a URL e cole em `config.js`

---

## Opção 1 — Docker (recomendado para ZimaOS, Unraid, Synology, etc.)

### Pré-requisito
Docker instalado no sistema.

### 1. Coloque os arquivos na pasta de dados

No ZimaOS o caminho correto é `/DATA/Aplicativos/dashboard`:
```bash
mkdir -p /DATA/Aplicativos/dashboard/public
cp server.js config.js package.json /DATA/Aplicativos/dashboard/
cp public/index.html /DATA/Aplicativos/dashboard/public/
```

### 2. Edite o config.js

```bash
nano /DATA/Aplicativos/dashboard/config.js
```

### 3. Suba o container

⚠️ A porta no `-p` deve ser a mesma definida em `config.js` nos dois lados:

```bash
docker run -d \
  --name dashboard \
  --restart always \
  -p 3001:3001 \
  -v /DATA/Aplicativos/dashboard:/app \
  -w /app \
  node:18-alpine \
  node /app/server.js
```

### 4. Verifique os logs

```bash
docker logs dashboard
```

Deve aparecer:
```
  ║  Dashboard iniciado!  ║
  ║  Local:   http://localhost:3001
  ║  Rede:    http://IP-DA-MAQUINA:3001
```

### 5. Acesse

```
http://IP-DA-MAQUINA:3001
```

### Comandos úteis Docker

```bash
# Ver se está rodando
docker ps | grep dashboard

# Ver logs em tempo real
docker logs -f dashboard

# Reiniciar após editar config.js
docker restart dashboard

# Parar
docker stop dashboard

# Remover container
docker rm -f dashboard
```

### Atualizar config.js no Docker

```bash
nano /DATA/Aplicativos/dashboard/config.js
docker restart dashboard
```

---

## Opção 2 — Node.js direto (Linux com apt)

### Pré-requisito

```bash
# Verificar versão (precisa ser 18+)
node --version

# Instalar se necessário (Ubuntu/Debian)
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs
```

### 1. Coloque os arquivos e configure

```bash
mkdir -p /opt/dashboard/public
cp server.js config.js package.json /opt/dashboard/
cp public/index.html /opt/dashboard/public/
nano /opt/dashboard/config.js
```

### 2. Inicie manualmente

```bash
cd /opt/dashboard
node server.js
```

### 3. Acesse

```
http://IP-DA-MAQUINA:3001
```

---

## Opção 3 — Serviço systemd (Linux — iniciar com o sistema)

### 1. Siga a Opção 2 para instalar os arquivos em /opt/dashboard

### 2. Descobrir o caminho do Node.js

```bash
which node
# ex: /usr/bin/node
```

Se diferente de `/usr/bin/node`, edite `dashboard.service` e corrija `ExecStart=`.

### 3. Instalar o serviço

```bash
sudo cp dashboard.service /etc/systemd/system/
sudo systemctl daemon-reload
```

### 4. Ativar no boot e iniciar

```bash
sudo systemctl enable dashboard
sudo systemctl start dashboard
```

### 5. Verificar

```bash
sudo systemctl status dashboard
```

Deve aparecer `Active: active (running)`.

### Comandos úteis systemd

```bash
# Ver logs em tempo real
journalctl -u dashboard -f

# Reiniciar após editar config.js
sudo systemctl restart dashboard

# Parar
sudo systemctl stop dashboard

# Desativar do boot
sudo systemctl disable dashboard
```

---

## Acessar de qualquer dispositivo

```
http://IP-DA-MAQUINA:3001
```

Para descobrir o IP:
```bash
ip a | grep "inet " | grep -v 127
```

---

## APIs utilizadas

| Dado    | Fonte                    | Chave necessária |
|---------|--------------------------|------------------|
| Clima   | open-meteo.com           | ❌ Não           |
| Câmbio  | exchangerate-api.com     | ❌ Não           |
| Câmbio  | frankfurter.app (backup) | ❌ Não           |
| Agenda  | Google Calendar iCal     | ❌ Não           |
