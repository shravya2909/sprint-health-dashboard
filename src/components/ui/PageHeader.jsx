import Breadcrumb from './Breadcrumb';

// Standard top of a page: breadcrumb, title with inline badges, one line of
// context, optional actions on the right, and optional tabs underneath.
export default function PageHeader({ breadcrumb, title, badges, description, actions, tabs }) {
  return (
    <header className="animate-fade-in">
      {breadcrumb && <Breadcrumb items={breadcrumb} />}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight text-white">{title}</h1>
            {badges}
          </div>
          {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-500">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-end gap-3">{actions}</div>}
      </div>
      {tabs}
    </header>
  );
}
