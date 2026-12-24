package pgxtx

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// NewPool ouvre le pool de connexions partagé par tous les services, avec des réglages explicites (pgxpool.New seul
// garde une connexion inactive 30 minutes et n'impose aucune limite aux transactions laissées ouvertes).
//
//   - MinConns 0 et MaxConnIdleTime court : à vide, le service ne garde aucune connexion ouverte vers Postgres
//     — sauf celle que le relais d'outbox réserve pour son LISTEN, qui ne consomme pas de trafic ;
//   - idle_in_transaction_session_timeout : Postgres coupe de lui-même une transaction laissée ouverte, au lieu de
//     retenir un verrou et une connexion jusqu'au redémarrage du service.
//
// Réglages par variable d'environnement : PG_MAX_CONNS, PG_IDLE_SECONDS, PG_LIFETIME_SECONDS,
// PG_IDLE_TX_TIMEOUT_SECONDS (0 désactive la coupure).
func NewPool(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = int32(envInt("PG_MAX_CONNS", 8))
	cfg.MinConns = 0
	cfg.MaxConnIdleTime = time.Duration(envInt("PG_IDLE_SECONDS", 120)) * time.Second
	cfg.MaxConnLifetime = time.Duration(envInt("PG_LIFETIME_SECONDS", 1800)) * time.Second
	cfg.MaxConnLifetimeJitter = cfg.MaxConnLifetime / 10 // les connexions ne se renouvellent pas toutes en même temps

	// Une transaction oubliée ouverte est coupée par Postgres. Le relais republie alors la ligne avec le même
	// identifiant, que le bus déduplique : aucun événement n'est perdu.
	if s := envInt("PG_IDLE_TX_TIMEOUT_SECONDS", 60); s > 0 {
		if cfg.ConnConfig.RuntimeParams == nil {
			cfg.ConnConfig.RuntimeParams = map[string]string{}
		}
		cfg.ConnConfig.RuntimeParams["idle_in_transaction_session_timeout"] = fmt.Sprintf("%d", s*1000)
	}
	return pgxpool.NewWithConfig(ctx, cfg)
}

func envInt(name string, def int) int {
	if v := os.Getenv(name); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			return n
		}
	}
	return def
}
