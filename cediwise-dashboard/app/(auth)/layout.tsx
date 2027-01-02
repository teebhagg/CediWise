export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-svh place-items-center bg-hero p-4">
      {children}
    </div>
  );
}
