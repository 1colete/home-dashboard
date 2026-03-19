# Instalação como serviço systemd

## 1. Copiar os arquivos para /opt/dashboard

```bash
sudo mkdir -p /opt/dashboard/public
sudo cp server.js config.js package.json /opt/dashboard/
sudo cp public/index.html /opt/dashboard/public/
```

## 2. Editar o config.js no servidor

```bash
sudo nano /opt/dashboard/config.js
```

Ajuste especialmente:
- `weather.latitude` e `longitude` da sua cidade
- `calendar.ical_urls` com a URL do Google Calendar
- `server.port` se quiser mudar a porta

## 3. Descobrir o caminho do Node.js

```bash
which node
# ex: /usr/bin/node  ou  /usr/local/bin/node
```

Se o caminho for diferente de `/usr/bin/node`, edite o arquivo
`dashboard.service` e corrija a linha `ExecStart=`.

## 4. Instalar o serviço

```bash
sudo cp dashboard.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable dashboard
sudo systemctl start dashboard
```

## 5. Verificar se está rodando

```bash
sudo systemctl status dashboard
```

## Comandos úteis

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

## Acessar

- No mesmo computador: http://localhost:3000
- Pela rede local:     http://IP-DA-MAQUINA:3000

Para saber o IP da máquina:
```bash
ip a | grep "inet " | grep -v 127
```
