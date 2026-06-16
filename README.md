# ⚡ Image2Power

**Conversor de imagens e SVG para Microsoft Power Apps.**

Ferramenta online, simples e responsiva que transforma imagens (PNG, JPG, JPEG, WEBP, GIF, SVG) e códigos SVG em formatos prontos para **copiar e colar no Power Apps** — Data URL Base64, SVG minificado, SVG URI encoded e fórmulas Power Fx totalmente personalizáveis.

Roda **100% no navegador**. Nenhum arquivo ou dado é enviado para servidores externos.

---

## ✨ Funcionalidades

- **Upload de imagem** por clique, *arrastar e soltar* ou **colar com Ctrl+V** (PNG, JPG, JPEG, WEBP, GIF, SVG).
- **Entrada manual de SVG**: cole códigos grandes e processe (atalho **Ctrl+Enter**).
- **Otimização de imagem** (via canvas): redimensione pela largura máxima, ajuste a qualidade e troque o formato (WEBP/JPEG/PNG) para caber nos limites do Power Apps — com indicador de **economia em %**.
- **Pré-visualização** segura da imagem/SVG (renderizada como imagem, sem executar scripts).
- **Validação de SVG** com o parser nativo (avisa sobre erros de sintaxe).
- **Informações da fonte**: nome, tipo, **dimensões**, tamanho original e tamanho convertido.
- **Layout de duas colunas** (entrada + saída estilo editor de código) no desktop; coluna única no celular.
- **Quatro formatos de saída**: `Data URL Base64`, `SVG minificado`, `SVG URI encoded`, `Fórmula Power Apps`.
- **Fórmula Power Apps totalmente personalizável**:
  - Manter cores originais **ou** aplicar uma **cor única** (branco, preto, presets ou cor personalizada via seletor/hex).
  - **Cor dinâmica**: gera a fórmula com `Substitute(...)` e uma variável (ex.: `varIconColor`) para trocar a cor em tempo de execução.
  - Codificação ajustável: `EncodeUrl` (recomendado), `URI direto (%-encoded)` ou `Base64`.
  - **Aparência do código**: saída **legível (indentada)** ou **compacta (1 linha)**.
- **Botões**: Copiar (com *fallback* e feedback visual), Reconverter, Baixar `.txt` e Limpar.
- **Contador de caracteres** e tamanho, com **aviso** quando o resultado é grande demais para o Power Apps.
- **Tema claro/escuro** com persistência.
- **Acessível**: *skip link*, navegação por teclado, *labels*, foco visível e bom contraste.

---

## 🚀 Como usar

1. Abra o aplicativo (veja a publicação abaixo) ou simplesmente abra o `index.html` no navegador.
2. Escolha uma aba:
   - **Upload de Imagem** → arraste ou selecione um arquivo.
   - **Código SVG** → cole o código e clique em **Processar SVG**.
3. Selecione o **formato de saída** desejado.
4. Para a **Fórmula Power Apps**, personalize a cor e a codificação como preferir.
5. Clique em **Copiar resultado** (ou **Baixar .txt**) e cole no seu Power App. ✅

### Exemplos de saída

```text
# Imagem (raster)
data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...

# SVG URI encoded
data:image/svg+xml;utf8,%3Csvg%20xmlns%3D...

# Fórmula Power Apps (EncodeUrl)
"data:image/svg+xml;utf8," & EncodeUrl("<svg xmlns='...'>...</svg>")

# Fórmula Power Apps (URI direto)
"data:image/svg+xml;utf8,%3Csvg...%3E"

# Fórmula Power Apps com cor dinâmica
"data:image/svg+xml;utf8," & EncodeUrl(Substitute("<svg ... fill='__ICONCOLOR__' ...>", "__ICONCOLOR__", varIconColor))
```

> Para a cor dinâmica, defina a variável antes de usar a imagem, por exemplo:
> `Set(varIconColor, "#FFFFFF")` (no `OnVisible` da tela ou `OnStart` do app).

---

## 🌐 Como publicar no GitHub Pages

1. Envie os arquivos para um repositório no GitHub (este projeto).
2. No GitHub, vá em **Settings → Pages**.
3. Em **Build and deployment → Source**, escolha **Deploy from a branch**.
4. Selecione a branch `main` e a pasta `/ (root)` e clique em **Save**.
5. Aguarde alguns instantes e acesse:
   `https://<seu-usuario>.github.io/Image2Power/`

Como o app é totalmente estático, também funciona abrindo o `index.html` diretamente no navegador.

---

## 🛠️ Tecnologias usadas

- **HTML5** semântico
- **CSS3** puro (variáveis CSS, grid/flexbox, tema claro/escuro, responsivo)
- **JavaScript** puro (ES6+), sem frameworks, sem dependências, sem CDN
- APIs nativas do navegador: **FileReader**, **Clipboard API**, **Blob**, **Canvas** (otimização), **DOMParser** (validação) e **URL**

Sem backend · sem npm · sem build. É só abrir e usar.

---

## 📁 Estrutura

```text
Image2Power/
├── index.html    # Estrutura e interface
├── style.css     # Estilos, tema e responsividade
├── script.js     # Lógica de conversão e interação
├── README.md     # Este arquivo
├── LICENSE       # Licença MIT
└── .nojekyll     # Garante a publicação correta no GitHub Pages
```

---

## 🔒 Privacidade

Todo o processamento acontece localmente, no seu navegador. Nenhuma imagem, SVG ou resultado é transmitido para qualquer servidor.

---

## 📄 Licença

Distribuído sob a licença **MIT**. Veja o arquivo [LICENSE](LICENSE).

---

<p align="center">Criado para facilitar integrações com Power Apps.</p>
