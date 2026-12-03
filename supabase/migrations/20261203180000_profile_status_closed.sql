-- Conta encerrada a pedido do titular: situação própria, distinta da suspensão
-- decidida pela equipe. Fica numa migration separada porque o valor novo só pode ser
-- usado depois de confirmado (20261203180100_privacy_self_service usa o valor).
alter type public.profile_status add value if not exists 'closed';
