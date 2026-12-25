# Master Bounce

App para Mac (Monterey ou mais novo) que reconhece a sessão aberta no Logic Pro / Pro X, no Reaper ou no Pro Tools, exporta as pistas por grupo e envia a música ao Master Live.

- **Instalador:** `downloads/Master-Bounce.dmg`
- **Atualização automática:** o app lê `latest.json` e baixa `master-bounce-VERSAO.json.gz` da raiz deste repositório. Isso só funciona com o repositório público.
- **Código:** `boot.js` é a casca que escolhe a versão; o resto do conteúdo é atualizável.
- **Nova versão:** mude `version` em `package.json` e rode `node release.js . "nota 1\nnota 2"`.
- **Testes:** `node test/run.js` (usa DAWs simuladas).
