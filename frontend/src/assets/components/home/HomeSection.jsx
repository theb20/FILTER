import { Link } from "react-router-dom";

/**
 * Primitives de mise en page de l'accueil.
 *
 * Toute la page d'accueil passe par ces trois éléments : la largeur de lecture (`Container`),
 * le rythme vertical entre les sections (`RHYTHM`) et l'en-tête de section (`HomeSection`).
 * Les changer ici recale la page entière ; aucune section ne redéfinit ses marges de son côté.
 */

/** Largeur de lecture : 1280 px au centre, 64 px de marge en grand écran, 24 px sur tablette, 16 px sur téléphone. */
export const CONTAINER = "mx-auto w-full max-w-reading px-4 md:px-6 lg:px-10 xl:px-16";

/** Rythme vertical entre les sections : 56 px sur téléphone, 80 px sur tablette, 96 px sur grand écran. */
export const RHYTHM = "space-y-14 md:space-y-20 xl:space-y-24";

export function Container({ as: Tag = "div", className = "", children, ...rest }) {
  return (
    <Tag className={`${CONTAINER} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * En-tête de section : titre à gauche, lien « voir tout » à droite.
 * `action` : `{ to, label }` — omis, la ligne ne porte que le titre.
 */
export function SectionHeading({ id, eyebrow, title, action }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      <div className="min-w-0">
        {eyebrow && <p className="text-micro font-semibold uppercase text-link">{eyebrow}</p>}
        <h2 id={id} className="text-h2 font-bold text-night">
          {title}
        </h2>
      </div>
      {action && (
        <Link
          to={action.to}
          className="-my-2.5 inline-flex min-h-[44px] shrink-0 items-center py-2.5 text-small font-semibold text-link transition-colors duration-200 ease-out hover:text-night hover:underline"
        >
          {action.label} <span aria-hidden="true">→</span>
        </Link>
      )}
    </div>
  );
}

/**
 * Section de l'accueil : `<section>` étiquetée par son titre, contenue dans la largeur de lecture.
 * `contained={false}` : le contenu sort du conteneur (bandes pleine largeur), à charge de la section de se cadrer.
 */
export default function HomeSection({
  id,
  eyebrow,
  title,
  action,
  contained = true,
  className = "",
  children,
  ...rest
}) {
  const titleId = id ? `${id}-title` : undefined;
  const head = title ? <SectionHeading id={titleId} eyebrow={eyebrow} title={title} action={action} /> : null;
  const body = title ? <div className="mt-6 md:mt-8">{children}</div> : children;

  return (
    <section id={id} aria-labelledby={titleId} className={className} {...rest}>
      {contained ? (
        <Container>
          {head}
          {body}
        </Container>
      ) : (
        <>
          {head && <Container>{head}</Container>}
          {body}
        </>
      )}
    </section>
  );
}
