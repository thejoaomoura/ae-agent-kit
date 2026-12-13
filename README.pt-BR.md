# ae-agent-kit

Skills e scripts que deixam agentes de código (Claude Code, OpenAI Codex) operar o **Adobe After Effects** no Windows: rodar ExtendScript e receber JSON de volta, cortar uma edição na batida, montar lyric videos e renderizar em lote com o aerender, inclusive WebM com transparência.

[English](README.md)

## O que tem aqui

| Skill | O que faz |
|---|---|
| `ae-run-jsx` | Roda um `.jsx` no After Effects aberto (`AfterFX.exe -r`) e devolve o resultado do script em JSON. As outras skills usam esta. |
| `ae-beatcut` | Detecta as batidas com librosa e põe marcadores nelas ou distribui os clipes/painéis selecionados entre elas. |
| `ae-kinetic-type` | Transforma uma letra com tempos (`.lrc` ou TSV) em uma camada de texto animada por linha: `pop`, `typewriter` ou `slide`, com encaixe opcional nas batidas. |
| `ae-batch-render` | Enfileira comps por seleção, prefixo de nome ou pasta, grava um `.bat` do aerender, renderiza sem abrir a interface e converte para WebM VP9 com alfa. |

## Instalar

Requisitos: Windows com After Effects, Python 3.9+ e, para as batidas, `pip install librosa soundfile`. FFmpeg no PATH para gerar WebM.

```bash
git clone https://github.com/thejoaomoura/ae-agent-kit
cd ae-agent-kit
python install.py                  # Claude Code (~/.claude/skills) e Codex (~/.agents/skills)
python install.py --target codex   # ou só um deles
python install.py --dry-run        # mostra o que seria copiado
```

No After Effects, ligue **Edit > Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network**. Sem isso, o resultado não volta para o agente.

## Usar

Peça ao agente com suas palavras, por exemplo:

- "Marca as batidas de `musica.mp3` na comp aberta e corta os clipes selecionados a cada 2 tempos."
- "Faz um lyric video vertical com `letra.lrc` no estilo pop, encaixado nas batidas."
- "Enfileira todas as comps que começam com `AL_` com o template com alfa e me entrega em WebM."

No Codex dá para chamar a skill direto, como `$ae-beatcut`. Os scripts também rodam sem agente:

```bash
python skills/ae-run-jsx/scripts/ae_run.py skills/ae-beatcut/scripts/beatcut.jsx --args-file examples/args_beatcut.json
```

Ou dentro do AE: **File > Scripts > Run Script File...** e escolha o `.jsx` (um diálogo pede a entrada).

## Testes

Não precisa do After Effects: os `.jsx` são validados como ES3 e executados de ponta a ponta num AE simulado.

```bash
npm install && npm test
python -m unittest discover -s tests -p "test_*.py"
```

## Contribuir

Issues e pull requests são bem-vindos, em inglês ou português. Veja [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença

[MIT](LICENSE). After Effects é marca registrada da Adobe; este projeto não tem vínculo com a Adobe.
