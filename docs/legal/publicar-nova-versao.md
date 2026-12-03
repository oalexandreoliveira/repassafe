# Publicar uma nova versão dos Termos de uso e da Política de privacidade

Desde 03/12/2026, cada versão publicada fica em `private.legal_document_versions`,
com o texto exato que o app exibe, o hash desse texto, a data de vigência e o fim
do prazo em que o aceite da versão anterior ainda vale. O envio do cadastro e o
registro do aceite consultam essa tabela. As funções não mudam mais a cada versão.

## Passos

1. **Texto.** Altere `src/features/registration/legal.ts` e a constante
   `legalVersion` em `src/features/registration/schemas.ts` (formato `AAAA-MM-DD`).
   Revisão jurídica antes de publicar, quando a mudança for material.
2. **Migration.** Crie uma migration que registra os dois documentos da nova
   versão e, se houver transição, define o prazo da anterior:

   ```sql
   update private.legal_document_versions
   set accepted_until = timestamptz 'AAAA-MM-DD 00:00:00-03'
   where version = '<versão anterior>';

   insert into private.legal_document_versions
     (document, version, content, content_hash, effective_from, accepted_until)
   values
     ('terms', '<nova>', $doc$<JSON do documento>$doc$, '<sha256>', timestamptz '<início>', null),
     ('privacy', '<nova>', $doc$<JSON do documento>$doc$, '<sha256>', timestamptz '<início>', null);
   ```

   O conteúdo é `JSON.stringify(legalDocuments.terms)` e
   `JSON.stringify(legalDocuments.privacy)`, sem quebras nem espaços extras. O hash
   é o SHA-256 em hexadecimal desse texto. O banco recusa a linha se o hash não
   corresponder ao conteúdo, e `tests/legal-versions.test.ts` falha se o texto da
   migration for diferente do que o app exibe.
3. **Prazo da versão anterior.** Sem `accepted_until`, o aceite anterior deixa de
   valer assim que a nova versão entra em vigor. Defina um prazo curto (um ou dois
   dias) para cobrir a janela entre a migration e a promoção do app. Contas já
   aprovadas seguem operando; o novo aceite é pedido no próximo envio do cadastro.
4. **Aviso.** Se a versão anterior prometer comunicar mudanças relevantes, inclua na
   mesma migration a notificação `legal.updated` com o resumo das alterações, como
   em `20261116210000_legal_documents_2026_11_16.sql`.
5. **Ordem de publicação.** Migration primeiro, promoção do app depois. Durante o
   prazo, os dois textos são aceitos.

## Garantias

- O texto de cada versão aceita fica no banco e não pode ser alterado, apagado nem
  truncado. Só o fim do prazo de aceite pode ser definido depois.
- Um aceite novo só é gravado para uma versão vigente (ou dentro do prazo) e com o
  hash do texto registrado.
- Aceites anteriores a 03/12/2026 continuam valendo pela versão, como antes; eles
  não são reconferidos contra o texto registrado.
