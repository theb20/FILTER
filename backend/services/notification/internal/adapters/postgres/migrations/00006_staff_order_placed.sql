-- +goose Up
-- E-mail interne, distinct de la confirmation envoyée au client.
-- Les destinataires sont les membres actifs du personnel disposant de orders:read.
INSERT INTO templates (key, locale, subject, preheader, title, paragraphs, cta_label, cta_path, cta_base, note, row_fields)
VALUES
  ('staff.order_placed', 'fr', 'Nouvelle commande {number} reçue', 'Une commande attend le traitement de votre équipe.', 'Nouvelle commande reçue', ARRAY['La commande {number} vient d''être passée.', 'Consultez son détail dans le back-office pour organiser son traitement.']::text[], 'Ouvrir la commande', '/orders/{order_id}', 'backoffice', 'Cet e-mail est destiné au personnel autorisé à consulter les commandes.', ARRAY['number:Commande', 'customer_email:E-mail du client', 'total:Total TTC', 'at:Date']::text[]),
  ('staff.order_placed', 'en', 'New order {number} received', 'An order is waiting for your team.', 'New order received', ARRAY['Order {number} has just been placed.', 'Open its details in the back office to arrange processing.']::text[], 'Open order', '/orders/{order_id}', 'backoffice', 'This email is for staff authorized to view orders.', ARRAY['number:Order', 'customer_email:Customer email', 'total:Total', 'at:Date']::text[]),
  ('staff.order_placed', 'es', 'Nuevo pedido {number} recibido', 'Hay un pedido pendiente para su equipo.', 'Nuevo pedido recibido', ARRAY['Se acaba de realizar el pedido {number}.', 'Consulte sus detalles en el back office para organizar su tramitación.']::text[], 'Abrir pedido', '/orders/{order_id}', 'backoffice', 'Este correo está destinado al personal autorizado para consultar pedidos.', ARRAY['number:Pedido', 'customer_email:Correo del cliente', 'total:Total', 'at:Fecha']::text[])
ON CONFLICT (key, locale) DO NOTHING;

-- +goose Down
DELETE FROM templates WHERE key = 'staff.order_placed';
