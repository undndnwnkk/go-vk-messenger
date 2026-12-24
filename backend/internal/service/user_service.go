package service

import (
	"context"
	"errors"
	"fmt"
	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/repository"
	"golang.org/x/crypto/bcrypt"
	"log"
	"regexp"
	"strings"
	"time"
)

var usernamePattern = regexp.MustCompile(`^[a-z0-9_]{3,32}$`)

type UserRepositoryInterface interface {
	Create(ctx context.Context, user model.User) (string, error)
	GetByUsername(ctx context.Context, username string) (*model.User, error)
	GetByID(ctx context.Context, id string) (*model.User, error)
	Search(ctx context.Context, excludeID, prefix string, limit int) ([]model.UserSummary, error)
	ListContacts(ctx context.Context, userID string, limit int) ([]model.UserSummary, error)
}

const (
	DefaultUserSearchLimit = 20
	maxUserSearchLimit     = 50
)

type UserService struct {
	repo         UserRepositoryInterface
	jwtService   *JWTService
	loginLimiter *LoginLimiter
}

func NewUserService(repo UserRepositoryInterface, jwtService *JWTService) *UserService {
	return NewUserServiceWithLimiter(repo, jwtService, NewLoginLimiter(NewMemoryAttempts(time.Now)))
}

func NewUserServiceWithLimiter(repo UserRepositoryInterface, jwtService *JWTService, limiter *LoginLimiter) *UserService {
	return &UserService{repo: repo, jwtService: jwtService, loginLimiter: limiter}
}

func (s *UserService) Register(ctx context.Context, req model.CreateUserRequest) (string, error) {
	username := normalizeUsername(req.Username)
	if !validUsername(username) {
		return "", ErrInvalidUsername
	}

	if len([]byte(req.Password)) < 8 {
		return "", ErrShortPassword
	}
	if len([]byte(req.Password)) > 72 {
		return "", ErrLongPassword
	}

	pswdHash, err := hashPassword(req.Password)
	if err != nil {
		return "", fmt.Errorf("error while hashing: %w", err)
	}

	user := model.User{Username: username, PasswordHash: pswdHash}
	id, err := s.repo.Create(ctx, user)
	if err != nil {
		return "", repoErrHandler(err)
	}

	token, err := s.jwtService.GenerateToken(id)
	if err != nil {
		return "", err
	}

	return token, nil
}

func (s *UserService) Login(ctx context.Context, req model.CreateUserRequest, address string) (string, error) {
	username := normalizeUsername(req.Username)
	if !validUsername(username) {
		return "", ErrInvalidCredentials
	}
	allowed, err := s.loginLimiter.Check(ctx, username, address)
	if err != nil {
		log.Printf("login limiter failed: %v", err)
		return "", ErrRateLimiterUnavailable
	}
	if !allowed {
		return "", ErrTooManyLogins
	}
	user, err := s.repo.GetByUsername(ctx, username)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return "", ErrInvalidCredentials
		}
		return "", fmt.Errorf("get user by username: %w", err)
	}

	if !checkPasswordHash(req.Password, user.PasswordHash) {
		return "", ErrInvalidCredentials
	}

	if err := s.loginLimiter.Reset(ctx, username, address); err != nil {
		log.Printf("login limiter reset failed: %v", err)
	}

	token, err := s.jwtService.GenerateToken(user.ID)
	if err != nil {
		return "", err
	}

	return token, nil
}

func normalizeUsername(username string) string {
	return strings.ToLower(strings.TrimSpace(username))
}

func validUsername(username string) bool {
	return usernamePattern.MatchString(username)
}

func (s *UserService) GetUserByID(ctx context.Context, id string) (*model.User, error) {
	user, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, repoErrHandler(err)
	}
	if user == nil {
		return nil, ErrNilUser
	}
	return user, nil
}

func (s *UserService) SearchUsers(ctx context.Context, currentUserID, query string, limit int) ([]model.UserSummary, error) {
	if limit < 1 {
		return nil, ErrInvalidLimit
	}
	if !storableText(query) {
		return nil, ErrInvalidText
	}
	limit = min(limit, maxUserSearchLimit)

	prefix := normalizeUsername(strings.TrimPrefix(strings.TrimSpace(query), "@"))
	if prefix == "" {
		return s.repo.ListContacts(ctx, currentUserID, limit)
	}
	return s.repo.Search(ctx, currentUserID, prefix, limit)
}

func hashPassword(password string) (string, error) {
	bytes, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	return string(bytes), err
}

func checkPasswordHash(password, hash string) bool {
	err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(password))
	return err == nil
}

func repoErrHandler(err error) error {
	if errors.Is(err, repository.ErrUsernameTaken) {
		return ErrUserAlreadyExists
	}
	if errors.Is(err, repository.ErrUserNotFound) {
		return ErrUserNotFound
	}
	return err
}

var (
	ErrInvalidUsername    = errors.New("invalid username")
	ErrUserNotFound       = errors.New("user not found")
	ErrUserAlreadyExists  = errors.New("user already exists")
	ErrShortPassword      = errors.New("password too short")
	ErrLongPassword       = errors.New("password too long")
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrTooManyLogins      = errors.New("too many login attempts")
	ErrNilUser            = errors.New("repository returned nil user")
)
