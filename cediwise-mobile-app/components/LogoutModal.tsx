import { AppDialog } from '@/components/AppDialog';
import { LogOut } from 'lucide-react-native';

interface LogoutModalProps {
    visible: boolean;
    onClose: () => void;
    onConfirm: () => void;
    tone?: 'warning' | 'success';
    /** Set when signing out would delete data that exists only on this phone. */
    riskMessage?: string | null;
}

export function LogoutModal({ visible, onClose, onConfirm, tone = 'warning', riskMessage }: LogoutModalProps) {
    const iconColor = tone === 'warning' ? '#F87171' : '#22C55E';

    return (
        <AppDialog
            visible={visible}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
            icon={<LogOut size={22} color={iconColor} />}
            title={riskMessage ? "Unsynced data" : "Confirm Logout"}
            description={riskMessage ?? "You're about to sign out. You'll need to authenticate again to re-enter CediWise."}
            primaryLabel={riskMessage ? "Sign out and delete" : "Logout"}
            primaryButtonClassName={riskMessage ? "bg-red-500" : undefined}
            primaryLabelClassName={riskMessage ? "text-white" : undefined}
            onPrimary={onConfirm}
            secondaryLabel={riskMessage ? "Stay signed in" : "Cancel"}
            onSecondary={onClose}
        />
    );
}
