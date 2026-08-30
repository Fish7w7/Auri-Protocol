# `@auri/protocol`

Contrato de comunicação compartilhado entre Auri Extension, Auri Desktop e o futuro bridge/native host. O pacote recebe dados JSON, valida a fronteira em runtime com Zod e oferece tipos TypeScript inferidos por método.

Ele **não** implementa transporte, Electron, APIs de extensão, banco, servidor, WebSocket, UI nem regras internas de domínio. O transporte inicialmente planejado é:

```text
Browser Extension → Native Messaging → Auri bridge/Desktop
```

O framing do Native Messaging e todos os demais detalhes de I/O pertencem aos projetos consumidores. O contrato continua válido caso o transporte mude.

## Versões

- Package version: `0.1.0`, usada para releases e evolução da biblioteca.
- Protocol version: `1`, presente no wire como `protocolVersion`.

A package version pode mudar sem alterar o protocolo. `protocolVersion` só aumenta quando houver uma mudança incompatível no formato wire. O pacote permanece `private: true` para impedir publicação acidental; isso não impede consumo local, por Git ou workspace. A publicação poderá ser habilitada depois que a distribuição do scope `@auri` for decidida.

## Envelope

Requests e responses usam `id` para correlação. Responses também carregam `method`, permitindo validar o `result` correto sem estado externo.

```json
{
  "kind": "request",
  "protocolVersion": 1,
  "id": "request-id",
  "method": "work.open",
  "params": { "workId": "work-1" }
}
```

```json
{
  "kind": "response",
  "protocolVersion": 1,
  "id": "request-id",
  "method": "work.open",
  "ok": true,
  "result": { "opened": true }
}
```

```json
{
  "kind": "response",
  "protocolVersion": 1,
  "id": "request-id",
  "method": "work.open",
  "ok": false,
  "error": {
    "code": "WORK_NOT_FOUND",
    "message": "Obra não encontrada"
  }
}
```

Todos os objetos são estritos: campos desconhecidos, método, versão, params ou result inválidos são rejeitados.

## Handshake e compatibilidade

`system.hello` é o handshake básico, não uma capability opcional. O cliente informa sua identidade e `supportedProtocolVersions`; o servidor devolve a versão selecionada, sua identidade e as capabilities suportadas. As versões dos aplicativos são fornecidas pelos consumidores e não são fixadas pelo pacote.

- `protocolVersion` resolve diferenças incompatíveis de **wire format**. Peers incompatíveis não devem continuar a operação normal.
- `capabilities` resolvem diferenças de **feature**. O cliente deve ocultar ou desabilitar ações ausentes.

Capabilities v1: `work.resolve`, `work.open`, `source.add`, `progress.update` e `desktop.openAddWork`.

## Métodos v1

- `system.hello`: negocia protocolo, identidade e funcionalidades.
- `work.resolve`: recebe `PageContext` e retorna `matched`, `not_found` ou `ambiguous`.
- `work.open`: solicita que o Desktop mostre uma obra.
- `desktop.openAddWork`: solicita a abertura do formulário real com um draft limitado.
- `source.add`: transporta a intenção de adicionar uma fonte sem definir preferência ou invariantes internas.
- `progress.update`: transporta capítulo textual e contexto opcional; regressão, histórico e Undo continuam no Desktop.

## Uso

```ts
import {
  createRequest,
  parseProtocolMessage,
  safeParseProtocolMessage,
} from "@auri/protocol";

const outgoing = createRequest("ext-42", "work.resolve", {
  url: "https://reader.example/work/chapter-327.5",
  title: "Example Work — Chapter 327.5",
  detectedChapter: {
    value: "327.5",
    numericValue: 327.5,
    confidence: "high",
    source: "page-title",
  },
});

// No lado Desktop, depois que o transporte entregar o JSON:
const parsed = safeParseProtocolMessage(outgoing);
if (!parsed.success) {
  // Converter a falha para um ProtocolError adequado na fronteira.
}

const trustedMessage = parseProtocolMessage(outgoing);
```

Também são exportados `parseRequest`, `parseResponse`, suas variantes `safeParse*`, schemas reutilizáveis e helpers `createSuccessResponse`/`createErrorResponse`.

O mapa `protocolMethodSchemas` é a fonte de verdade para params e result. Assim, `ProtocolRequest<'progress.update'>` infere os params corretos e `ProtocolResult<'work.resolve'>` infere a união discriminada do resultado.

## Erros

Os códigos públicos são: `INVALID_MESSAGE`, `UNSUPPORTED_PROTOCOL_VERSION`, `METHOD_NOT_SUPPORTED`, `INVALID_PARAMS`, `UNAUTHORIZED_CLIENT`, `AURI_NOT_READY`, `WORK_NOT_FOUND`, `SOURCE_NOT_FOUND`, `AMBIGUOUS_MATCH`, `CONFLICT`, `VALIDATION_ERROR`, `OPERATION_CANCELLED` e `INTERNAL_ERROR`.

`ProtocolError.details`, quando usado, aceita no máximo 16 pares rasos com valores `string`, `number`, `boolean` ou `null`. Nunca envie stack traces, erros brutos, dados de banco ou informação sensível.

## Segurança

Schemas aplicam limites a IDs, títulos, capítulos, nomes, URLs, erros e candidatos. URLs aceitam apenas HTTP(S). O campo opcional `domain` é somente metadata: o Desktop deve derivar e validar o hostname real de `url` para decisões sensíveis. Validação do protocolo não substitui autorização nem regras do Desktop.

`MAX_PROTOCOL_MESSAGE_BYTES` recomenda o limite conservador de 256 KiB para JSON serializado. O pacote não implementa medição, serialização ou framing. O wire aceita somente estruturas JSON-safe; não use `Date`, `Map`, `Set`, `BigInt`, `Buffer`, `Error` ou instâncias de classes.

## Desenvolvimento

```sh
npm install
npm test
npm run typecheck
npm run build
```

O build gera ESM, CommonJS, declarations e sourcemaps em `dist/`. Consumidores devem importar apenas de `@auri/protocol`, nunca de caminhos internos.

## Adicionando um método

1. Crie schemas estritos de `params` e `result` em `src/methods.ts`.
2. Registre-os em `protocolMethodSchemas` e em `PROTOCOL_METHODS`.
3. Inclua os envelopes do método em `src/message.ts`.
4. Adicione capability somente se a feature for opcional e negociável.
5. Cubra request, response, rejeições e inferência no teste.
6. Aumente `protocolVersion` apenas se o wire mudar de forma incompatível.
