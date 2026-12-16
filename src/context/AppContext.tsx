import React from "react";
import { NavigationProvider, useNavigation } from "./NavigationContext";
import { AuthProfileProvider } from "./AuthProfileContext";
import { DataProvider } from "./DataContext";

export { useNavigation };

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
    children,
}) => {
    return (
        <NavigationProvider>
            <AuthProfileProvider>
                <DataProvider>{children}</DataProvider>
            </AuthProfileProvider>
        </NavigationProvider>
    );
};
