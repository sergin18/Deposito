# Loja – Depósito Nossa Senhora Aparecida

Requisitos: Node.js 22.5 ou superior.

## Rodar
    npm install
    ADMIN_USER=admin ADMIN_PASS='sua-senha-forte' npm start
Abra http://localhost:3000 (loja) e http://localhost:3000/admin.html (painel).
`ADMIN_USER` e `ADMIN_PASS` só são usados na 1ª execução (criam o administrador). Depois, troque a senha no painel.

## Dados
Banco SQLite e fotos ficam na pasta `data/` (ou em `DATA_DIR`). Faça backup dessa pasta. Em hospedagem na nuvem, use um disco persistente.

## Publicar
Qualquer serviço Node (Render, Railway, VPS). Comando de início: `npm start`. Defina `ADMIN_PASS`, e `DATA_DIR` apontando para o disco persistente. Use HTTPS.
